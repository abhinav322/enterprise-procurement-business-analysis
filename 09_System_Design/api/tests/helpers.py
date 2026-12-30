from datetime import date, timedelta
import sqlite3

import main

EMPLOYEE, OTHER_EMPLOYEE, FINANCE_EMPLOYEE = 1, 2, 4
MANAGER, FINANCE, PROCUREMENT_HEAD = 10, 11, 12
SNAPSHOT = "2026-11-09T12:00:00Z"


def payload(**changes):
    body = {
        "requester_id": EMPLOYEE,
        "vendor_id": 1,
        "category": "Hardware",
        "item_description": "Test laptops",
        "quantity": 1,
        "unit_price_inr": 30_000,
        "needed_by": (date.today() + timedelta(days=30)).isoformat(),
    }
    return {**body, **changes}


def create(client, amount=30_000, **changes):
    response = client.post("/api/requisitions", json=payload(unit_price_inr=amount, **changes))
    assert response.status_code == 201, response.text
    return response.json()["req_id"]


def decide(client, req_id, user, decision="Approved"):
    return client.patch(
        f"/api/requisitions/{req_id}/decision",
        json={"actor_user_id": user, "decision": decision},
    )


def scalar(sql, *args):
    conn = sqlite3.connect(main.DATABASE)
    try:
        return conn.execute(sql, args).fetchone()[0]
    finally:
        conn.close()


def execute(sql, *args):
    conn = sqlite3.connect(main.DATABASE)
    try:
        with conn:
            conn.execute(sql, args)
    finally:
        conn.close()
