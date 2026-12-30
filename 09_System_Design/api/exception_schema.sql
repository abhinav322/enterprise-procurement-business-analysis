-- FR-10: resolution tracking for invoice exceptions.
-- Lives only in the API copy of the database, so the fixed SQL / Power BI
-- reporting baseline from step 07 is never changed.
CREATE TABLE IF NOT EXISTS invoice_exceptions (
    invoice_id  INTEGER PRIMARY KEY REFERENCES invoices(invoice_id),
    status      TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open','Resolved')),
    assigned_to INTEGER REFERENCES users(user_id),
    updated_at  TEXT NOT NULL
);

-- Append-only: one row per change, never updated or deleted by the API.
CREATE TABLE IF NOT EXISTS invoice_exception_history (
    history_id    INTEGER PRIMARY KEY,
    invoice_id    INTEGER NOT NULL REFERENCES invoices(invoice_id),
    event_at      TEXT NOT NULL,
    actor_user_id INTEGER NOT NULL REFERENCES users(user_id),
    action        TEXT NOT NULL,
    note          TEXT
);
