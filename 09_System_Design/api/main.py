"""Meridian case-study API: requisitions, approvals and invoice exceptions.

First run:   python setup_demo.py            (builds meridian_api.db)
Run locally: python -m uvicorn main:app --reload
Visit:       http://127.0.0.1:8000/docs

This is a local demonstration prototype, without user authentication or production controls.
"""
from datetime import date, datetime, timezone
from contextlib import closing
from pathlib import Path
import sqlite3
from typing import Literal

from fastapi import FastAPI, HTTPException, Query, status
from pydantic import BaseModel, Field

DATABASE = Path(__file__).resolve().parent / "meridian_api.db"
EXCEPTION_SCHEMA = Path(__file__).resolve().parent / "exception_schema.sql"
OVERDUE_HOURS = 48  # Illustrative case-study threshold (FR-07), not an agreed SLA.

ApproverRole = Literal["Department Manager", "Finance Controller", "Head of Procurement"]
FINANCE_VIEW_ROLES = {"Finance Controller", "Head of Procurement", "Procurement Manager"}

app = FastAPI(title="Meridian Procurement API", version="0.2.0")


def connect() -> sqlite3.Connection:
    """Open the demo database, adding the exception-tracking tables if needed."""
    if not DATABASE.exists():
        raise HTTPException(500, "Database not found. Run: python setup_demo.py")
    conn = sqlite3.connect(DATABASE)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.executescript(EXCEPTION_SCHEMA.read_text(encoding="utf-8"))
    return conn


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def get_actor(conn: sqlite3.Connection, user_id: int) -> sqlite3.Row:
    """Look up the acting user. This is a role lookup, NOT authentication."""
    actor = conn.execute(
        "SELECT user_id, full_name, role FROM users WHERE user_id = ?", (user_id,)
    ).fetchone()
    if actor is None:
        raise HTTPException(404, "User not found")
    return actor


def required_stages(amount_inr: int) -> list[str]:
    """Approval policy (FR-04): the ordered roles needed for a request value."""
    stages = ["Department Manager"]
    if amount_inr > 50_000:
        stages.append("Finance Controller")
    if amount_inr > 250_000:
        stages.append("Head of Procurement")
    return stages


class RequisitionCreate(BaseModel):
    requester_id: int = Field(gt=0)
    vendor_id: int = Field(gt=0)
    category: str = Field(min_length=2)
    item_description: str = Field(min_length=3)
    quantity: int = Field(gt=0)
    unit_price_inr: int = Field(gt=0)
    priority: Literal["Normal", "Urgent"] = "Normal"
    needed_by: date


@app.post("/api/requisitions", status_code=status.HTTP_201_CREATED)
def create_requisition(req: RequisitionCreate):
    """Validate and persist a request, starting its first approval stage."""
    if req.needed_by <= date.today():
        raise HTTPException(400, "needed_by must be a future date")

    conn = connect()
    try:
        requester = conn.execute(
            "SELECT department, role FROM users WHERE user_id = ?", (req.requester_id,)
        ).fetchone()
        if requester is None:
            raise HTTPException(404, "Requester not found")
        if requester["role"] != "Employee":
            raise HTTPException(400, "Requester must have the Employee role")

        vendor = conn.execute(
            "SELECT category, is_active FROM vendors WHERE vendor_id = ?", (req.vendor_id,)
        ).fetchone()
        if vendor is None:
            raise HTTPException(404, "Vendor not found")
        if not vendor["is_active"]:
            raise HTTPException(400, "Vendor is inactive")
        if req.category != vendor["category"]:
            raise HTTPException(400, "Category must match the selected vendor")

        amount = req.quantity * req.unit_price_inr
        stages = required_stages(amount)
        now = utc_now()

        # The transaction saves the request, first approval stage and audit event together.
        with conn:
            cursor = conn.execute(
                """INSERT INTO requisitions
                   (requester_id, vendor_id, department, category, item_description,
                    quantity, unit_price_inr, priority, needed_by, created_at, status)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')""",
                (req.requester_id, req.vendor_id, requester["department"],
                 req.category, req.item_description, req.quantity,
                 req.unit_price_inr, req.priority, req.needed_by.isoformat(), now),
            )
            req_id = cursor.lastrowid
            conn.execute(
                """INSERT INTO approvals
                   (req_id, stage_no, approver_role, decision, assigned_at, decided_at)
                   VALUES (?, 1, ?, 'Pending', ?, NULL)""",
                (req_id, stages[0], now),
            )
            conn.execute(
                """INSERT INTO audit_log (req_id, event_at, actor, event_type, details)
                   VALUES (?, ?, ?, 'REQUEST_CREATED', ?)""",
                (req_id, now, f"Requester {req.requester_id}", "Created via prototype API"),
            )

        return {
            "req_id": req_id,
            "status": "Pending",
            "amount_inr": amount,
            "next_approver_role": stages[0],
            "required_approval_stages": stages,
        }
    finally:
        conn.close()


@app.get("/api/requisitions")
def list_requisitions(
    actor_user_id: int = Query(gt=0),
    status: Literal["Pending", "Approved", "Rejected"] | None = None,
):
    """FR-02 / FR-11: employees see only their own requests; other roles see all."""
    with closing(connect()) as conn:
        actor = get_actor(conn, actor_user_id)
        rows = conn.execute(
            """SELECT r.req_id, r.requester_id, r.department, r.item_description,
                      r.amount_inr, r.priority, r.created_at AS submitted_at, r.status,
                      (SELECT a.approver_role FROM approvals a
                        WHERE a.req_id = r.req_id AND a.decision = 'Pending'
                        ORDER BY a.stage_no LIMIT 1) AS current_approver_role,
                      COALESCE((SELECT MAX(a.decided_at) FROM approvals a
                        WHERE a.req_id = r.req_id), r.created_at) AS last_updated_at
               FROM requisitions r
               WHERE (? <> 'Employee' OR r.requester_id = ?)
                 AND (? IS NULL OR r.status = ?)
               ORDER BY r.created_at DESC, r.req_id DESC""",
            (actor["role"], actor_user_id, status, status),
        ).fetchall()
        return {"count": len(rows), "requisitions": [dict(row) for row in rows]}


@app.get("/api/requisitions/{req_id}")
def get_requisition(req_id: int, actor_user_id: int = Query(gt=0)):
    """FR-03 / FR-11: one request with its approval history."""
    with closing(connect()) as conn:
        actor = get_actor(conn, actor_user_id)
        requisition = conn.execute(
            "SELECT * FROM requisitions WHERE req_id = ?", (req_id,)
        ).fetchone()
        if requisition is None:
            raise HTTPException(404, "Requisition not found")
        if actor["role"] == "Employee" and requisition["requester_id"] != actor_user_id:
            raise HTTPException(403, "Employees can only view their own requisitions")

        approvals = conn.execute(
            """SELECT stage_no, approver_role, decision, assigned_at, decided_at
               FROM approvals WHERE req_id = ? ORDER BY stage_no""",
            (req_id,),
        ).fetchall()
        return {
            "requisition": dict(requisition),
            "approvals": [dict(row) for row in approvals],
        }


@app.get("/api/approvals/pending")
def pending_approvals(
    actor_user_id: int = Query(gt=0),
    role: ApproverRole | None = None,
    overdue: bool | None = None,
    as_of: datetime | None = Query(
        default=None,
        description="Measure age at this time instead of now. "
        "Use 2026-11-09T12:00:00Z to match the SQL and Power BI snapshot.",
    ),
):
    """FR-06 / FR-07: open approval stages, oldest first, with age and overdue flag."""
    moment = as_of or datetime.now(timezone.utc)
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)

    with closing(connect()) as conn:
        if get_actor(conn, actor_user_id)["role"] == "Employee":
            raise HTTPException(403, "Employees cannot view the approval queue")
        rows = conn.execute(
            """SELECT a.req_id, r.department, r.item_description, r.amount_inr, r.priority,
                      a.stage_no, a.approver_role AS current_approver_role, a.assigned_at
               FROM approvals a JOIN requisitions r ON r.req_id = a.req_id
               WHERE a.decision = 'Pending' AND (? IS NULL OR a.approver_role = ?)
               ORDER BY a.assigned_at, a.req_id""",
            (role, role),
        ).fetchall()

    queue = []
    for row in rows:
        assigned = datetime.fromisoformat(row["assigned_at"].replace("Z", "+00:00"))
        age_hours = (moment - assigned).total_seconds() / 3600
        if age_hours < 0:
            continue  # Not yet assigned at the requested point in time.
        is_overdue = age_hours > OVERDUE_HOURS
        if overdue is None or overdue == is_overdue:
            queue.append({**dict(row), "age_hours": round(age_hours, 1), "overdue": is_overdue})
    return {
        "overdue_threshold_hours": OVERDUE_HOURS,
        "count": len(queue),
        "overdue_count": sum(item["overdue"] for item in queue),
        "approvals": queue,
    }


class ApprovalDecision(BaseModel):
    actor_user_id: int = Field(gt=0)
    decision: Literal["Approved", "Rejected"]


@app.patch("/api/requisitions/{req_id}/decision")
def decide_requisition(req_id: int, action: ApprovalDecision):
    """Demo approval routing. actor_user_id is NOT authentication."""
    conn = connect()
    try:
        actor = get_actor(conn, action.actor_user_id)

        requisition = conn.execute(
            "SELECT amount_inr, status FROM requisitions WHERE req_id = ?", (req_id,)
        ).fetchone()
        if requisition is None:
            raise HTTPException(404, "Requisition not found")
        if requisition["status"] != "Pending":
            raise HTTPException(409, "Requisition is already finalized")

        stage = conn.execute(
            """SELECT approval_id, stage_no, approver_role
               FROM approvals WHERE req_id = ? AND decision = 'Pending'
               ORDER BY stage_no LIMIT 1""",
            (req_id,),
        ).fetchone()
        if stage is None:
            raise HTTPException(409, "No pending approval stage")
        if actor["role"] != stage["approver_role"]:
            # Denied attempts are kept in the audit trail (FRD section 08).
            with conn:
                conn.execute(
                    """INSERT INTO audit_log (req_id, event_at, actor, event_type, details)
                       VALUES (?, ?, ?, 'APPROVAL_DENIED', ?)""",
                    (req_id, utc_now(), f"User {action.actor_user_id}",
                     f"Stage {stage['stage_no']}: {actor['role']} is not the assigned role"),
                )
            raise HTTPException(403, "This user role cannot decide this stage")

        required_roles = required_stages(requisition["amount_inr"])
        now = utc_now()
        next_role = None
        new_status = "Pending"
        with conn:
            updated = conn.execute(
                """UPDATE approvals SET decision = ?, decided_at = ?
                   WHERE approval_id = ? AND decision = 'Pending'""",
                (action.decision, now, stage["approval_id"]),
            )
            if updated.rowcount != 1:
                raise HTTPException(409, "Approval stage already decided")

            if action.decision == "Rejected":
                new_status = "Rejected"
            elif stage["stage_no"] < len(required_roles):
                next_role = required_roles[stage["stage_no"]]
                conn.execute(
                    """INSERT INTO approvals
                       (req_id, stage_no, approver_role, decision, assigned_at, decided_at)
                       VALUES (?, ?, ?, 'Pending', ?, NULL)""",
                    (req_id, stage["stage_no"] + 1, next_role, now),
                )
            else:
                new_status = "Approved"

            conn.execute(
                "UPDATE requisitions SET status = ? WHERE req_id = ?",
                (new_status, req_id),
            )
            conn.execute(
                """INSERT INTO audit_log (req_id, event_at, actor, event_type, details)
                   VALUES (?, ?, ?, ?, ?)""",
                (req_id, now, f"User {action.actor_user_id}",
                 "APPROVAL_DECIDED", f"Stage {stage['stage_no']}: {action.decision}"),
            )

        return {
            "req_id": req_id,
            "decision": action.decision,
            "status": new_status,
            "next_approver_role": next_role,
        }
    finally:
        conn.close()


# --- Invoice exceptions (FR-09, FR-10) ---------------------------------------------

# Same three-way match rule and order as query 08 in 07_business_analysis.sql.
EXCEPTION_QUERY = """
SELECT * FROM (
  SELECT i.invoice_id, po.po_id, r.req_id, v.vendor_name, r.department,
         r.quantity AS po_qty, gr.accepted_qty, i.invoice_qty,
         r.amount_inr AS po_value_inr, i.invoice_amount_inr,
         i.invoice_qty - r.quantity AS invoice_qty_variance,
         gr.accepted_qty - r.quantity AS accepted_qty_variance,
         i.invoice_amount_inr - r.amount_inr AS amount_variance_inr,
         CASE
           WHEN gr.receipt_id IS NULL THEN 'Missing goods receipt'
           WHEN gr.accepted_qty <> r.quantity THEN 'Accepted quantity mismatch'
           WHEN i.invoice_qty <> r.quantity THEN 'Invoice quantity mismatch'
           WHEN i.invoice_amount_inr <> r.amount_inr THEN 'Invoice amount mismatch'
         END AS exception_type,
         COALESCE(x.status, 'Open') AS resolution_status,
         x.assigned_to, u.full_name AS assigned_to_name, x.updated_at
  FROM invoices i
  JOIN purchase_orders po ON po.po_id = i.po_id
  JOIN requisitions r ON r.req_id = po.req_id
  JOIN vendors v ON v.vendor_id = po.vendor_id
  LEFT JOIN goods_receipts gr ON gr.po_id = po.po_id
  LEFT JOIN invoice_exceptions x ON x.invoice_id = i.invoice_id
  LEFT JOIN users u ON u.user_id = x.assigned_to
) WHERE exception_type IS NOT NULL
"""


class ExceptionUpdate(BaseModel):
    actor_user_id: int = Field(gt=0)
    assigned_to: int | None = Field(default=None, gt=0)
    note: str | None = Field(default=None, max_length=500)
    status: Literal["Open", "Resolved"] | None = None


def load_exception(conn: sqlite3.Connection, invoice_id: int) -> dict:
    row = conn.execute(
        EXCEPTION_QUERY + " AND invoice_id = ?", (invoice_id,)
    ).fetchone()
    if row is None:
        raise HTTPException(404, "No exception found for this invoice")
    history = conn.execute(
        """SELECT event_at, actor_user_id, action, note
           FROM invoice_exception_history WHERE invoice_id = ? ORDER BY history_id""",
        (invoice_id,),
    ).fetchall()
    return {**dict(row), "history": [dict(item) for item in history]}


def require_finance_view(conn: sqlite3.Connection, user_id: int) -> None:
    if get_actor(conn, user_id)["role"] not in FINANCE_VIEW_ROLES:
        raise HTTPException(403, "This role cannot view invoice exceptions")


@app.get("/api/invoice-exceptions")
def list_invoice_exceptions(
    actor_user_id: int = Query(gt=0),
    status: Literal["Open", "Resolved"] | None = None,
):
    """FR-09: invoices that do not match their purchase order and goods receipt."""
    with closing(connect()) as conn:
        require_finance_view(conn, actor_user_id)
        rows = conn.execute(
            EXCEPTION_QUERY + " AND (? IS NULL OR resolution_status = ?) ORDER BY invoice_id",
            (status, status),
        ).fetchall()
        return {"count": len(rows), "exceptions": [dict(row) for row in rows]}


@app.get("/api/invoice-exceptions/{invoice_id}")
def get_invoice_exception(invoice_id: int, actor_user_id: int = Query(gt=0)):
    """FR-09 / FR-10: one exception with its full change history."""
    with closing(connect()) as conn:
        require_finance_view(conn, actor_user_id)
        return load_exception(conn, invoice_id)


@app.patch("/api/invoice-exceptions/{invoice_id}")
def update_invoice_exception(invoice_id: int, change: ExceptionUpdate):
    """FR-10: assign, annotate, resolve or reopen. Every change is kept in the history."""
    note = (change.note or "").strip() or None
    with closing(connect()) as conn:
        if get_actor(conn, change.actor_user_id)["role"] != "Finance Controller":
            raise HTTPException(403, "Only a Finance Controller can update invoice exceptions")

        with conn:
            conn.execute("BEGIN IMMEDIATE")
            current = load_exception(conn, invoice_id)
            actions = []

            assignee = current["assigned_to"]
            if change.assigned_to is not None and change.assigned_to != assignee:
                user = conn.execute(
                    "SELECT full_name, department FROM users WHERE user_id = ?",
                    (change.assigned_to,),
                ).fetchone()
                if user is None:
                    raise HTTPException(404, "Assignee not found")
                if user["department"] != "Finance":
                    raise HTTPException(400, "Exceptions can only be assigned to Finance users")
                assignee = change.assigned_to
                actions.append(f"Assigned to {user['full_name']}")

            new_status = change.status or current["resolution_status"]
            if new_status != current["resolution_status"]:
                if note is None:
                    raise HTTPException(400, "A note is required to resolve or reopen an exception")
                actions.append("Resolved" if new_status == "Resolved" else "Reopened")

            if not actions and note is None:
                raise HTTPException(400, "Nothing to update")

            now = utc_now()
            conn.execute(
                """INSERT INTO invoice_exceptions (invoice_id, status, assigned_to, updated_at)
                   VALUES (?, ?, ?, ?)
                   ON CONFLICT(invoice_id) DO UPDATE SET status = excluded.status,
                     assigned_to = excluded.assigned_to, updated_at = excluded.updated_at""",
                (invoice_id, new_status, assignee, now),
            )
            conn.execute(
                """INSERT INTO invoice_exception_history
                   (invoice_id, event_at, actor_user_id, action, note) VALUES (?, ?, ?, ?, ?)""",
                (invoice_id, now, change.actor_user_id, "; ".join(actions) or "Note added", note),
            )
        return load_exception(conn, invoice_id)
