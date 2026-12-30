"""FR-04 to FR-07 and FR-11: routing, decisions, queue and overdue flag."""
from datetime import datetime, timedelta, timezone

import pytest
from helpers import (EMPLOYEE, FINANCE, MANAGER, PROCUREMENT_HEAD, SNAPSHOT, create,
                     decide, execute, payload, scalar)

M, F, H = "Department Manager", "Finance Controller", "Head of Procurement"


@pytest.mark.parametrize("amount, stages", [
    (50_000, [M]), (50_001, [M, F]), (250_000, [M, F]), (250_001, [M, F, H]),
])
def test_value_decides_the_approval_chain(client, amount, stages):
    response = client.post("/api/requisitions", json=payload(unit_price_inr=amount))
    assert response.json()["required_approval_stages"] == stages


def test_three_stage_approval_runs_in_order(client):
    req_id = create(client, 250_001)
    assert decide(client, req_id, MANAGER).json()["next_approver_role"] == F
    assert decide(client, req_id, FINANCE).json()["next_approver_role"] == H
    assert decide(client, req_id, PROCUREMENT_HEAD).json()["status"] == "Approved"
    history = client.get(f"/api/requisitions/{req_id}",
                         params={"actor_user_id": EMPLOYEE}).json()["approvals"]
    assert [(a["approver_role"], a["decision"]) for a in history] == [
        (M, "Approved"), (F, "Approved"), (H, "Approved")]


def test_rejection_closes_the_request(client):
    req_id = create(client, 60_000)
    assert decide(client, req_id, MANAGER, "Rejected").json()["status"] == "Rejected"
    assert decide(client, req_id, FINANCE).status_code == 409


@pytest.mark.parametrize("user", [EMPLOYEE, FINANCE])
def test_wrong_role_is_denied_and_the_attempt_is_logged(client, user):
    req_id = create(client, 60_000)
    assert decide(client, req_id, user).status_code == 403
    assert scalar("SELECT status FROM requisitions WHERE req_id = ?", req_id) == "Pending"
    assert scalar("""SELECT COUNT(*) FROM audit_log
                     WHERE req_id = ? AND event_type = 'APPROVAL_DENIED'""", req_id) == 1


def queue(client, user=MANAGER, **params):
    return client.get("/api/approvals/pending", params={"actor_user_id": user, **params})


def test_queue_matches_the_sql_and_power_bi_snapshot(client):
    result = queue(client, as_of=SNAPSHOT).json()
    assert (result["count"], result["overdue_count"]) == (65, 59)


def test_queue_filters_by_role_and_overdue(client):
    finance = queue(client, role=F, as_of=SNAPSHOT).json()["approvals"]
    assert finance and {a["current_approver_role"] for a in finance} == {F}
    assert queue(client, overdue=True, as_of=SNAPSHOT).json()["count"] == 59
    assert queue(client, overdue=False, as_of=SNAPSHOT).json()["count"] == 6


@pytest.mark.parametrize("hours, overdue", [(48, False), (49, True)])
def test_stage_is_overdue_only_after_48_hours(client, hours, overdue):
    req_id = create(client)
    now = datetime(2027, 1, 10, 9, 0, tzinfo=timezone.utc)
    assigned = (now - timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:%SZ")
    execute("UPDATE approvals SET assigned_at = ? WHERE req_id = ?", assigned, req_id)
    rows = queue(client, as_of=now.isoformat()).json()["approvals"]
    row = next(a for a in rows if a["req_id"] == req_id)
    assert (row["age_hours"], row["overdue"]) == (hours, overdue)


def test_age_restarts_when_a_request_moves_to_the_next_stage(client):
    req_id = create(client, 60_000)
    execute("UPDATE approvals SET assigned_at = '2026-01-01T00:00:00Z' WHERE req_id = ?", req_id)
    decide(client, req_id, MANAGER)
    row = next(a for a in queue(client).json()["approvals"] if a["req_id"] == req_id)
    assert row["current_approver_role"] == F and not row["overdue"]


def test_employee_cannot_see_the_queue(client):
    assert queue(client, user=EMPLOYEE).status_code == 403
