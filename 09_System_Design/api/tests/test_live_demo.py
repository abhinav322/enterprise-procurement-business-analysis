"""The browser demo in docs/ must follow the same rules as this API."""
import json
import shutil
import subprocess
import sys

import pytest
from conftest import ROOT
from helpers import (EMPLOYEE, FINANCE, FINANCE_EMPLOYEE, MANAGER, PROCUREMENT_HEAD, SNAPSHOT,
                     decide, payload)

DOCS = ROOT / "docs"
sys.path.insert(0, str(DOCS))

RUNNER = """
require(process.argv[1] + '/data.js'); require(process.argv[1] + '/engine.js');
const steps = JSON.parse(require('fs').readFileSync(0, 'utf8'));
const engine = ProcurementEngine.create(MERIDIAN);
console.log(JSON.stringify(steps.map(([name, ...args]) => {
  try {
    const out = engine[name](...args);
    if (name === 'createRequest') return ['ok', out.id, out.amount, engine.requiredStages(out.amount)];
    if (name === 'decide') return ['ok', out.status, engine.pending(out)?.role ?? null];
    if (name === 'queue') return ['ok', out.map(({ r, a }) => [r.id, a.role, engine.overdue(a)])];
    if (name === 'list') return ['ok', out.map((r) => [r.id, r.status])];
    if (name === 'exceptions') return ['ok', out.map((c) => [c.id, c.type, c.status, c.qtyVariance, c.acceptedVariance, c.amountVariance])];
    return ['ok', out.status, out.assigned, out.history.map((h) => h.action)];
  } catch (e) { if (!e.status) throw e; return [e.status]; }
})));
"""


def demo(steps):
    result = subprocess.run(["node", "-e", RUNNER, str(DOCS)], input=json.dumps(steps),
                            capture_output=True, text=True, encoding="utf-8")
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def api(client, step):
    """Run one demo step against the real API and return it in the same shape."""
    name, *args = step
    if name == "createRequest":
        q = args[0]
        r = client.post("/api/requisitions", json=payload(
            requester_id=q["requester"], vendor_id=q["vendor"], category=q["category"],
            quantity=q["qty"], unit_price_inr=q["price"], needed_by=q["needed"]))
        body = r.json()
        good = lambda: [body["req_id"], body["amount_inr"], body["required_approval_stages"]]
    elif name == "decide":
        r = decide(client, *args)
        good = lambda: [r.json()["status"], r.json()["next_approver_role"]]
    elif name == "queue":
        r = client.get("/api/approvals/pending",
                       params={"actor_user_id": args[0], "as_of": SNAPSHOT, **args[1]})
        good = lambda: [[[a["req_id"], a["current_approver_role"], a["overdue"]]
                         for a in r.json()["approvals"]]]
    elif name == "list":
        r = client.get("/api/requisitions", params={"actor_user_id": args[0]})
        good = lambda: [[[q["req_id"], q["status"]] for q in r.json()["requisitions"]]]
    elif name == "exceptions":
        r = client.get("/api/invoice-exceptions", params={"actor_user_id": args[0]})
        good = lambda: [[[x["invoice_id"], x["exception_type"], x["resolution_status"],
                          x["invoice_qty_variance"], x["accepted_qty_variance"],
                          x["amount_variance_inr"]] for x in r.json()["exceptions"]]]
    else:
        change = dict(args[1])
        body = {"actor_user_id": change.pop("user"), **change}
        if "assigned" in body:
            body["assigned_to"] = body.pop("assigned")
        r = client.patch(f"/api/invoice-exceptions/{args[0]}", json=body)
        good = lambda: [r.json()["resolution_status"], r.json()["assigned_to"],
                        [h["action"] for h in r.json()["history"]]]
    return ["ok", *good()] if r.is_success else [r.status_code]


def new(**changes):
    return ["createRequest", {"requester": EMPLOYEE, "vendor": 1, "category": "Hardware", "item": "Laptops",
                              "qty": 1, "price": 30_000, "needed": "2035-01-01", **changes}]


STEPS = [
    ["queue", MANAGER, {}], ["queue", FINANCE, {"role": "Finance Controller"}],
    ["queue", MANAGER, {"overdue": False}], ["queue", EMPLOYEE, {}],
    ["list", EMPLOYEE], ["list", MANAGER], ["list", 999],
    new(price=50_000), new(price=50_001), new(price=250_000), new(price=250_001),
    new(qty=0), new(price=-1), new(needed="2020-01-01"), new(requester=99999), new(vendor=99999),
    new(requester=MANAGER), new(category="Software"),
    ["decide", 1413, FINANCE, "Approved"], ["decide", 1413, EMPLOYEE, "Approved"],
    ["decide", 1413, MANAGER, "Approved"], ["decide", 1413, FINANCE, "Approved"],
    ["decide", 1413, PROCUREMENT_HEAD, "Approved"], ["decide", 1413, PROCUREMENT_HEAD, "Approved"],
    ["decide", 1410, MANAGER, "Approved"], ["decide", 1411, MANAGER, "Rejected"],
    ["decide", 1411, FINANCE, "Approved"], ["decide", 999999, MANAGER, "Approved"],
    ["exceptions", FINANCE], ["exceptions", MANAGER], ["exceptions", EMPLOYEE],
    ["updateException", 4009, {"user": MANAGER, "note": "x"}],
    ["updateException", 4009, {"user": FINANCE}],
    ["updateException", 4009, {"user": FINANCE, "assigned": 1}],
    ["updateException", 4009, {"user": FINANCE, "assigned": 999}],
    ["updateException", 4009, {"user": FINANCE, "status": "Resolved"}],
    ["updateException", 4009, {"user": FINANCE, "assigned": FINANCE_EMPLOYEE}],
    ["updateException", 4009, {"user": FINANCE, "note": "Asked the vendor"}],
    ["updateException", 4009, {"user": FINANCE, "status": "Resolved", "note": "Credit note"}],
    ["updateException", 4009, {"user": FINANCE, "status": "Open", "note": "Wrong order"}],
    ["updateException", 999999, {"user": FINANCE, "note": "x"}],
    ["exceptions", FINANCE],
]


@pytest.mark.skipif(shutil.which("node") is None, reason="Node.js is not installed")
def test_demo_gives_the_same_answers_as_the_api(client):
    for step, shown in zip(STEPS, demo(STEPS), strict=True):
        assert shown == api(client, step), step


def test_demo_data_matches_the_published_csv_files():
    import build_data
    assert (DOCS / "data.js").read_text(encoding="utf-8") == build_data.render()
