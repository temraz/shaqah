-- How often the tenant pays: Monthly, Every 3 months or Every 6 months. Existing leases stay monthly.
ALTER TABLE contracts ADD COLUMN pay_every TEXT NOT NULL DEFAULT 'Monthly'
    CHECK (pay_every IN ('Monthly', 'Every 3 months', 'Every 6 months'));
