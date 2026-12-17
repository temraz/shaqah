-- Each apartment keeps the commission rates in force when it was created; changing the rates in
-- the admin settings only affects apartments created afterwards.
ALTER TABLE apartments ADD COLUMN owner_commission_pct NUMERIC(5,2), ADD COLUMN tenant_commission_pct NUMERIC(5,2);

CREATE FUNCTION apartments_stamp_commission() RETURNS trigger AS $$
BEGIN
    IF NEW.owner_commission_pct IS NULL THEN
        NEW.owner_commission_pct := COALESCE((SELECT (value #>> '{}')::numeric FROM settings WHERE key = 'owner_commission_pct'), 0);
    END IF;
    IF NEW.tenant_commission_pct IS NULL THEN
        NEW.tenant_commission_pct := COALESCE((SELECT (value #>> '{}')::numeric FROM settings WHERE key = 'tenant_commission_pct'), 2.5);
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER apartments_stamp_commission BEFORE INSERT ON apartments FOR EACH ROW EXECUTE FUNCTION apartments_stamp_commission();

-- Existing apartments keep today's rates.
UPDATE apartments SET
    owner_commission_pct  = COALESCE((SELECT (value #>> '{}')::numeric FROM settings WHERE key = 'owner_commission_pct'), 0),
    tenant_commission_pct = COALESCE((SELECT (value #>> '{}')::numeric FROM settings WHERE key = 'tenant_commission_pct'), 2.5);

ALTER TABLE apartments ALTER COLUMN owner_commission_pct SET NOT NULL, ALTER COLUMN tenant_commission_pct SET NOT NULL;
