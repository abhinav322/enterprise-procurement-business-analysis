"""FR-09 and FR-10: find invoice mismatches and track how they are resolved."""
from collections import Counter

import pytest
from helpers import (EMPLOYEE, FINANCE, FINANCE_EMPLOYEE, MANAGER, PROCUREMENT_HEAD, scalar)

URL = "/api/invoice-exceptions"
INVOICE = 4009  # Invoiced 87,000 against a purchase order of 85,000.


def update(client, user=FINANCE, invoice=INVOICE, **changes):
    return client.patch(f"{URL}/{invoice}", json={"actor_user_id": user, **changes})


def listing(client, user=FINANCE, **params):
    return client.get(URL, params={"actor_user_id": user, **params})


def test_exceptions_match_the_sql_baseline(client):
    rows = listing(client).json()["exceptions"]
    by_missing = Counter(r["exception_type"] == "Missing goods receipt" for r in rows)
    assert (by_missing[False], by_missing[True]) == (44, 1)
    assert len(rows) == scalar("SELECT COUNT(*) FROM invoices WHERE match_status <> 'Matched'")


def test_exception_shows_type_and_variance(client):
    row = client.get(f"{URL}/{INVOICE}", params={"actor_user_id": FINANCE}).json()
    assert row["exception_type"] == "Invoice amount mismatch"
    assert row["amount_variance_inr"] == 2_000
    assert (row["resolution_status"], row["history"]) == ("Open", [])


def test_assign_resolve_and_reopen_keeps_full_history(client):
    assert update(client, assigned_to=FINANCE_EMPLOYEE).json()["assigned_to_name"] == "Karan Nair"
    assert update(client, note="Asked vendor for a credit note").status_code == 200
    resolved = update(client, status="Resolved", note="Credit note received").json()
    assert resolved["resolution_status"] == "Resolved"
    assert INVOICE not in [r["invoice_id"] for r in
                           listing(client, status="Open").json()["exceptions"]]
    reopened = update(client, status="Open", note="Credit note was for the wrong order").json()
    assert reopened["assigned_to"] == FINANCE_EMPLOYEE
    assert [h["action"] for h in reopened["history"]] == [
        "Assigned to Karan Nair", "Note added", "Resolved", "Reopened"]


@pytest.mark.parametrize("changes, status", [
    ({"status": "Resolved"}, 400),                # a reason is required
    ({"status": "Resolved", "note": "   "}, 400),
    ({}, 400),                                    # nothing to change
    ({"assigned_to": 1}, 400),                    # not a Finance user
    ({"assigned_to": 999}, 404),
    ({"status": "Closed", "note": "x"}, 422),
])
def test_bad_update_changes_nothing(client, changes, status):
    assert update(client, **changes).status_code == status
    row = client.get(f"{URL}/{INVOICE}", params={"actor_user_id": FINANCE}).json()
    assert (row["resolution_status"], row["assigned_to"], row["history"]) == ("Open", None, [])


def test_only_finance_controller_can_update(client):
    for user in (EMPLOYEE, FINANCE_EMPLOYEE, MANAGER, PROCUREMENT_HEAD):
        assert update(client, user=user, note="x").status_code == 403


def test_only_finance_and_procurement_can_view(client):
    assert listing(client, user=PROCUREMENT_HEAD).status_code == 200
    assert listing(client, user=MANAGER).status_code == 403
    assert listing(client, user=EMPLOYEE).status_code == 403


def test_matched_invoice_is_not_an_exception(client):
    invoice = scalar("SELECT MIN(invoice_id) FROM invoices WHERE match_status = 'Matched'")
    assert update(client, invoice=invoice, note="x").status_code == 404
