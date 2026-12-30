# Procurement Requisition API Prototype

This is a **local FastAPI/SQLite prototype** implementing selected requirements for the fictional Meridian Global Services procurement workflow. It is not a deployed enterprise application.

## Supported endpoints

| Method | Route | Behaviour |
| --- | --- | --- |
| `POST` | `/api/requisitions` | Validates and creates a requisition and starts the approval workflow |
| `GET` | `/api/requisitions` | Lists requests; employees see only their own |
| `GET` | `/api/requisitions/{req_id}` | Retrieves a requisition and its approval history |
| `PATCH` | `/api/requisitions/{req_id}/decision` | Records an authorised-role stage approval or rejection |
| `GET` | `/api/approvals/pending` | Pending approval queue with age and a 48-hour overdue flag; filter by role or overdue |
| `GET` | `/api/invoice-exceptions` | Lists invoices that do not match their order and receipt |
| `GET` | `/api/invoice-exceptions/{invoice_id}` | One exception with its change history |
| `PATCH` | `/api/invoice-exceptions/{invoice_id}` | Assigns, annotates, resolves or reopens an exception |

Every `GET` takes an `actor_user_id`, which decides what that role may see. To get the same queue figures as the SQL and Power BI snapshot (65 pending, 59 overdue), add `as_of=2026-11-09T12:00:00Z`.

| Demo user | Role |
| --- | --- |
| 1 to 7 | Employee (4 is in Finance and can be assigned exceptions) |
| 10 | Department Manager |
| 11 | Finance Controller |
| 12 | Head of Procurement |

Approval policy in this case study:

- Amount up to ₹50,000: Department Manager
- ₹50,001–₹250,000: Department Manager, then Finance Controller
- Above ₹250,000: Department Manager, Finance Controller, then Head of Procurement

Stage ordering, finalised-request protection, requester/vendor existence checks, and positive quantity/unit-price validation are implemented in `main.py`.

## Run locally

From the **repository root**:

```powershell
python -m pip install -r requirements.txt
Set-Location 09_System_Design/api
python setup_demo.py
python -m uvicorn main:app --reload
```

`setup_demo.py` builds the database in one step. Run it again to reset the demo data.

Open `http://127.0.0.1:8000/docs` for Swagger UI. See `example_request.json` for an example request payload; its `needed_by` date must be a future date when the request is submitted.

The dedicated `meridian_api.db` is a copy: API requests do **not** modify the fixed SQL/Power BI reporting baseline.

## Tests

```powershell
python -m pip install -r requirements-dev.txt
python -m pytest 09_System_Design/api/tests
```

Run from the repository root; no running server is needed. Each test uses its own copy of the demo database. The tests cover FR-01 to FR-07 and FR-09 to FR-11, and check that the published SQL and Power BI figures can still be reproduced. GitHub Actions runs them on every push.

## Limitations

The submitted user ID is compared with the user's stored role, but **there is no authentication of the caller**. This prototype is not suitable for exposure to the public internet. Production access control, comprehensive audit security, notifications, ERP integration, deployment, and end-user sign-off are outside the implemented scope.
