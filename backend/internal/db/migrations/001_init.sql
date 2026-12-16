-- Shaqah schema v1. Every index below names the query it serves.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------- people ----------

CREATE TABLE users (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email       TEXT NOT NULL UNIQUE,                 -- sign-in lookup (verify code, register)
    name        TEXT NOT NULL,
    phone       TEXT NOT NULL DEFAULT '',
    role        TEXT NOT NULL CHECK (role IN ('owner', 'tenant', 'broker', 'admin')),
    terms_accepted_at TIMESTAMPTZ,
    blocked_at  TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Admin: list brokers (assign picker), list admins (email recipients).
CREATE INDEX users_role_idx ON users(role, name);
-- Owner adds a lease by hand: link it to the tenant's account by mobile number.
CREATE INDEX users_tenant_phone_idx ON users(phone) WHERE role = 'tenant';

-- One pending code per email (4 digits, hashed).
CREATE TABLE login_codes (
    email       TEXT PRIMARY KEY,
    code_hash   TEXT NOT NULL,
    expires_at  TIMESTAMPTZ NOT NULL,
    attempts    INT NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Cleanup of expired codes.
CREATE INDEX login_codes_expires_idx ON login_codes(expires_at);

-- ---------- apartments ----------

CREATE TABLE apartments (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    broker_id       UUID REFERENCES users(id) ON DELETE SET NULL,
    status          TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'awaiting_broker', 'listed', 'rented', 'paused')),
    unit_type       TEXT NOT NULL DEFAULT '',
    area_name       TEXT NOT NULL DEFAULT '',
    area_short      TEXT NOT NULL DEFAULT '',
    address_kind    TEXT NOT NULL DEFAULT '',
    address         TEXT NOT NULL DEFAULT '',
    lat             DOUBLE PRECISION,
    lng             DOUBLE PRECISION,
    sqm             INT,
    floor           INT,
    beds            INT NOT NULL DEFAULT 1,
    baths           INT NOT NULL DEFAULT 1,
    receptions      INT NOT NULL DEFAULT 1,
    balconies       INT NOT NULL DEFAULT 0,
    furnishing      TEXT NOT NULL DEFAULT '',
    kitchen         TEXT NOT NULL DEFAULT '',
    amenities       TEXT[] NOT NULL DEFAULT '{}',
    rent            INT,
    deposit_months  INT NOT NULL DEFAULT 2,
    min_contract    TEXT NOT NULL DEFAULT '1 year',
    pay_every       TEXT NOT NULL DEFAULT 'Monthly',
    available_from  DATE,
    suits           TEXT[] NOT NULL DEFAULT '{}',
    pets            BOOLEAN NOT NULL DEFAULT FALSE,
    description     TEXT NOT NULL DEFAULT '',
    photos          TEXT[] NOT NULL DEFAULT '{}',     -- ordered; the first is the cover
    views           INT NOT NULL DEFAULT 0,
    published_at    TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Owner dashboard: "my apartments", newest first.
CREATE INDEX apartments_owner_idx ON apartments(owner_id, created_at DESC);
-- Broker: "my apartments" and the attention list.
CREATE INDEX apartments_broker_idx ON apartments(broker_id, created_at DESC) WHERE broker_id IS NOT NULL;
-- Admin: apartments by status (waiting for a broker first).
CREATE INDEX apartments_status_idx ON apartments(status, created_at DESC);
-- Tenant browse: listed apartments, filtered by area and rent, sorted by date/rent/size.
CREATE INDEX apartments_listed_area_idx ON apartments(area_short, rent) WHERE status = 'listed';
CREATE INDEX apartments_listed_rent_idx ON apartments(rent) WHERE status = 'listed';
CREATE INDEX apartments_listed_new_idx ON apartments(published_at DESC) WHERE status = 'listed';
CREATE INDEX apartments_listed_sqm_idx ON apartments(sqm DESC) WHERE status = 'listed';
-- Tenant "must have" filter (amenities @> '{...}').
CREATE INDEX apartments_amenities_idx ON apartments USING GIN (amenities) WHERE status = 'listed';

-- Tenant saved apartments.
CREATE TABLE saved_apartments (
    tenant_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    apartment_id  UUID NOT NULL REFERENCES apartments(id) ON DELETE CASCADE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, apartment_id)              -- "my saved", newest via created_at below
);
CREATE INDEX saved_tenant_new_idx ON saved_apartments(tenant_id, created_at DESC);
-- Deleting an apartment / counting saves.
CREATE INDEX saved_apartment_idx ON saved_apartments(apartment_id);

-- ---------- visits & deals ----------

CREATE TABLE visits (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    apartment_id    UUID NOT NULL REFERENCES apartments(id) ON DELETE CASCADE,
    tenant_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    date            DATE NOT NULL,
    slot            TEXT NOT NULL CHECK (slot IN ('Morning', 'Afternoon', 'Evening')),
    note            TEXT NOT NULL DEFAULT '',
    status          TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'confirmed', 'done', 'cancelled')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Apartment page board: visits of one apartment by status.
CREATE INDEX visits_apartment_idx ON visits(apartment_id, status, date);
-- Tenant "my visits", newest date first.
CREATE INDEX visits_tenant_idx ON visits(tenant_id, date DESC);
-- One open request per tenant per apartment.
CREATE UNIQUE INDEX visits_one_open_idx ON visits(apartment_id, tenant_id) WHERE status IN ('new', 'confirmed');
-- Reminder job: confirmed visits today/tomorrow.
CREATE INDEX visits_confirmed_date_idx ON visits(date) WHERE status = 'confirmed';

CREATE TABLE opportunities (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    apartment_id    UUID NOT NULL REFERENCES apartments(id) ON DELETE CASCADE,
    broker_id       UUID NOT NULL REFERENCES users(id),
    tenant_id       UUID NOT NULL REFERENCES users(id),
    visit_id        UUID NOT NULL UNIQUE REFERENCES visits(id) ON DELETE CASCADE,  -- visit → its deal
    stage           TEXT NOT NULL DEFAULT 'Visit scheduled' CHECK (stage IN ('Visit scheduled', 'Visited', 'Negotiating', 'Won', 'Lost')),
    offered_rent    INT,
    lost_reason     TEXT NOT NULL DEFAULT '',
    lost_at         TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()   -- last activity (idle-deal check)
);
-- Apartment board (owner and broker) and lost list of one apartment.
CREATE INDEX opportunities_apartment_idx ON opportunities(apartment_id, stage, created_at DESC);
-- Broker attention: his open deals with no update for days.
CREATE INDEX opportunities_broker_idx ON opportunities(broker_id, stage, updated_at);

CREATE TABLE opportunity_notes (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    opportunity_id  UUID NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
    author_id       UUID REFERENCES users(id) ON DELETE SET NULL,
    body            TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Deal page: notes of a deal in order; board cards show the latest.
CREATE INDEX opportunity_notes_idx ON opportunity_notes(opportunity_id, created_at DESC);

-- ---------- contracts & rent ----------

CREATE TABLE contracts (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    apartment_id        UUID NOT NULL REFERENCES apartments(id) ON DELETE CASCADE,
    owner_id            UUID NOT NULL REFERENCES users(id),
    tenant_id           UUID REFERENCES users(id) ON DELETE SET NULL,
    broker_id           UUID REFERENCES users(id) ON DELETE SET NULL,
    opportunity_id      UUID REFERENCES opportunities(id) ON DELETE SET NULL,
    status              TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'ended')),
    tenant_name         TEXT NOT NULL DEFAULT '',
    tenant_phone        TEXT NOT NULL DEFAULT '',
    tenant_id_no        TEXT NOT NULL DEFAULT '',
    tenant_address      TEXT NOT NULL DEFAULT '',
    landlord_name       TEXT NOT NULL DEFAULT '',
    landlord_id_no      TEXT NOT NULL DEFAULT '',
    landlord_address    TEXT NOT NULL DEFAULT '',
    unit_desc           TEXT NOT NULL DEFAULT '',
    start_date          DATE NOT NULL,
    months              INT NOT NULL CHECK (months BETWEEN 1 AND 120),
    rent                INT NOT NULL CHECK (rent >= 0),
    deposit             INT NOT NULL DEFAULT 0,
    pay_day             INT NOT NULL DEFAULT 1 CHECK (pay_day BETWEEN 1 AND 28),
    increase_pct        NUMERIC(5,2) NOT NULL DEFAULT 10,
    utilities           TEXT[] NOT NULL DEFAULT '{}',
    notice_days         INT NOT NULL DEFAULT 60,
    late_months         INT NOT NULL DEFAULT 2,
    file_url            TEXT NOT NULL DEFAULT '',
    file_name           TEXT NOT NULL DEFAULT '',
    sent_to_owner       BOOLEAN NOT NULL DEFAULT FALSE,
    updated_by          UUID REFERENCES users(id) ON DELETE SET NULL,
    -- Commissions, fixed when the contract is activated (rates from settings at that moment).
    owner_commission_pct   NUMERIC(5,2),
    tenant_commission_pct  NUMERIC(5,2),
    owner_commission       INT,
    tenant_commission      INT,
    renewed_from        UUID REFERENCES contracts(id) ON DELETE SET NULL,
    activated_at        TIMESTAMPTZ,
    ended_at            TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Owner dashboard (drafts to approve, active leases) and apartment page.
CREATE INDEX contracts_owner_idx ON contracts(owner_id, status);
CREATE INDEX contracts_apartment_idx ON contracts(apartment_id, status, start_date DESC);
-- Tenant "my rental".
CREATE INDEX contracts_tenant_idx ON contracts(tenant_id, status) WHERE tenant_id IS NOT NULL;
-- Broker attention: his drafts.
CREATE INDEX contracts_broker_idx ON contracts(broker_id, status) WHERE broker_id IS NOT NULL;
-- At most one active lease per apartment, one draft per deal.
CREATE UNIQUE INDEX contracts_one_active_idx ON contracts(apartment_id) WHERE status = 'active';
CREATE UNIQUE INDEX contracts_one_draft_per_deal_idx ON contracts(opportunity_id) WHERE status = 'draft' AND opportunity_id IS NOT NULL;
-- Lease-ending reminder job.
CREATE INDEX contracts_active_end_idx ON contracts((start_date + make_interval(months => months))) WHERE status = 'active';

-- Annex 1: furniture and appliances.
CREATE TABLE inventory_items (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contract_id   UUID NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    position      INT NOT NULL DEFAULT 0,
    name          TEXT NOT NULL DEFAULT '',
    qty           INT NOT NULL DEFAULT 1 CHECK (qty > 0),
    condition     TEXT NOT NULL DEFAULT 'Good',
    value         INT NOT NULL DEFAULT 0,
    invoice_url   TEXT NOT NULL DEFAULT '',
    invoice_name  TEXT NOT NULL DEFAULT ''
);
-- Contract page: items in order.
CREATE INDEX inventory_contract_idx ON inventory_items(contract_id, position);

CREATE TABLE rent_payments (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contract_id   UUID NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    due_date      DATE NOT NULL,
    amount        INT NOT NULL,
    paid_at       DATE,
    method        TEXT NOT NULL DEFAULT '',
    -- The tenant's claim, waiting for the owner (claim_at set, paid_at null).
    claim_method  TEXT NOT NULL DEFAULT '',
    claim_note    TEXT NOT NULL DEFAULT '',
    claim_at      TIMESTAMPTZ,
    rejected_note TEXT NOT NULL DEFAULT '',
    rejected_at   TIMESTAMPTZ,
    UNIQUE (contract_id, due_date)                      -- schedule of a contract, in order
);
-- Dashboards and reminder job: unpaid payments by due date (late / due soon).
CREATE INDEX rent_unpaid_due_idx ON rent_payments(due_date) WHERE paid_at IS NULL;
-- Owner attention: proofs waiting for approval.
CREATE INDEX rent_claims_idx ON rent_payments(contract_id) WHERE claim_at IS NOT NULL AND paid_at IS NULL;
-- "Collected this month / year": paid payments by date.
CREATE INDEX rent_paid_idx ON rent_payments(contract_id, paid_at) WHERE paid_at IS NOT NULL;

-- Proof files (screenshots, PDFs, receipt photos) of a payment.
CREATE TABLE payment_files (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id  UUID NOT NULL REFERENCES rent_payments(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    url         TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX payment_files_payment_idx ON payment_files(payment_id, created_at);

-- ---------- notifications & settings ----------

CREATE TABLE notifications (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event       TEXT NOT NULL,
    title       TEXT NOT NULL,                   -- English
    body        TEXT NOT NULL DEFAULT '',
    title_ar    TEXT NOT NULL DEFAULT '',        -- Arabic, shown when the app is in Arabic
    body_ar     TEXT NOT NULL DEFAULT '',
    link        TEXT NOT NULL DEFAULT '',
    read_at     TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Bell: newest first, and the unread count.
CREATE INDEX notifications_user_idx ON notifications(user_id, created_at DESC);
CREATE INDEX notifications_unread_idx ON notifications(user_id) WHERE read_at IS NULL;

-- Admin settings (commission rates, …) as key → JSON value.
CREATE TABLE settings (
    key         TEXT PRIMARY KEY,
    value       JSONB NOT NULL,
    updated_by  UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO settings(key, value) VALUES ('owner_commission_pct', '0'), ('tenant_commission_pct', '2.5');

-- Email notification center: for each event and recipient role, send an email or not.
CREATE TABLE email_rules (
    event       TEXT NOT NULL,
    role        TEXT NOT NULL CHECK (role IN ('owner', 'tenant', 'broker', 'admin')),
    enabled     BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (event, role)                          -- lookup on every event
);

-- Every email sent (or failed), for the admin's log.
CREATE TABLE email_log (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event       TEXT NOT NULL,
    to_email    TEXT NOT NULL,
    subject     TEXT NOT NULL,
    status      TEXT NOT NULL CHECK (status IN ('sent', 'failed', 'skipped')),
    error       TEXT NOT NULL DEFAULT '',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX email_log_new_idx ON email_log(created_at DESC);
CREATE INDEX email_log_event_idx ON email_log(event, created_at DESC);

-- Daily reminders sent once (key like "due:<payment>:<date>").
CREATE TABLE reminder_log (
    key         TEXT PRIMARY KEY,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
