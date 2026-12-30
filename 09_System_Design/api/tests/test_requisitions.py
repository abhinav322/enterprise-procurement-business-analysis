"""FR-01, FR-02, FR-03 and FR-11: create, track and view requests."""
from datetime import date

import pytest
from helpers import (EMPLOYEE, FINANCE, MANAGER, OTHER_EMPLOYEE, create, decide,
                     payload, scalar)


def test_valid_request_is_created_with_calculated_amount(client):
    response = client.post("/api/requisitions", json=payload(quantity=2, unit_price_inr=20_000))
    assert response.status_code == 201
    body = response.json()
    assert (body["amount_inr"], body["status"]) == (40_000, "Pending")


@pytest.mark.parametrize("changes, status, message", [
    ({"quantity": 0}, 422, None),
    ({"unit_price_inr": 0}, 422, None),
    ({"unit_price_inr": -5}, 422, None),
    ({"needed_by": "not-a-date"}, 422, None),
    ({"needed_by": "2020-01-01"}, 400, "needed_by must be a future date"),
    ({"needed_by": date.today().isoformat()}, 400, "needed_by must be a future date"),
    ({"requester_id": 99999}, 404, "Requester not found"),
    ({"vendor_id": 99999}, 404, "Vendor not found"),
    ({"requester_id": MANAGER}, 400, "Requester must have the Employee role"),
    ({"category": "Software"}, 400, "Category must match the selected vendor"),
])
def test_invalid_request_is_refused_and_not_saved(client, changes, status, message):
    before = scalar("SELECT COUNT(*) FROM requisitions")
    response = client.post("/api/requisitions", json=payload(**changes))
    assert response.status_code == status
    if message:
        assert response.json()["detail"] == message
    assert scalar("SELECT COUNT(*) FROM requisitions") == before


def test_employee_lists_only_their_own_requests(client):
    req_id = create(client)
    mine = client.get("/api/requisitions", params={"actor_user_id": EMPLOYEE}).json()
    assert req_id in [r["req_id"] for r in mine["requisitions"]]
    assert {r["requester_id"] for r in mine["requisitions"]} == {EMPLOYEE}
    assert mine["count"] == scalar(
        "SELECT COUNT(*) FROM requisitions WHERE requester_id = ?", EMPLOYEE)


def test_manager_lists_all_requests(client):
    result = client.get("/api/requisitions", params={"actor_user_id": MANAGER}).json()
    assert result["count"] == 409


def test_list_shows_status_stage_and_last_update(client):
    req_id = create(client, 60_000)
    decide(client, req_id, MANAGER)
    rows = client.get("/api/requisitions",
                      params={"actor_user_id": EMPLOYEE, "status": "Pending"}).json()["requisitions"]
    row = next(r for r in rows if r["req_id"] == req_id)
    assert row["current_approver_role"] == "Finance Controller"
    assert row["last_updated_at"] == scalar(
        "SELECT decided_at FROM approvals WHERE req_id = ? AND stage_no = 1", req_id)


def test_employee_cannot_open_someone_elses_request(client):
    req_id = create(client)
    url = f"/api/requisitions/{req_id}"
    assert client.get(url, params={"actor_user_id": EMPLOYEE}).status_code == 200
    assert client.get(url, params={"actor_user_id": FINANCE}).status_code == 200
    assert client.get(url, params={"actor_user_id": OTHER_EMPLOYEE}).status_code == 403


def test_unknown_request_or_user_returns_404(client):
    assert client.get("/api/requisitions/999999", params={"actor_user_id": MANAGER}).status_code == 404
    assert client.get("/api/requisitions", params={"actor_user_id": 999}).status_code == 404
