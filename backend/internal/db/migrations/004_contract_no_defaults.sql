-- A new contract draft starts blank: every term is chosen by the property manager and the owner.
ALTER TABLE contracts
    ALTER COLUMN start_date DROP NOT NULL,
    ALTER COLUMN months DROP NOT NULL,
    ALTER COLUMN deposit DROP NOT NULL, ALTER COLUMN deposit DROP DEFAULT,
    ALTER COLUMN pay_day DROP NOT NULL, ALTER COLUMN pay_day DROP DEFAULT,
    ALTER COLUMN increase_pct DROP NOT NULL, ALTER COLUMN increase_pct DROP DEFAULT,
    ALTER COLUMN notice_days DROP NOT NULL, ALTER COLUMN notice_days DROP DEFAULT,
    ALTER COLUMN late_months DROP NOT NULL, ALTER COLUMN late_months DROP DEFAULT;
