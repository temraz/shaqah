-- When a deal was closed (Won with commission proof); cleared when it leaves Won.
ALTER TABLE opportunities ADD COLUMN won_at TIMESTAMPTZ;
UPDATE opportunities SET won_at = updated_at WHERE stage = 'Won';

-- Admin dashboard: counts and sums per time window.
CREATE INDEX IF NOT EXISTS visits_created_idx ON visits(created_at);
CREATE INDEX IF NOT EXISTS opportunities_created_idx ON opportunities(created_at);
CREATE INDEX IF NOT EXISTS opportunities_won_idx ON opportunities(won_at) WHERE won_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS contracts_activated_idx ON contracts(activated_at) WHERE activated_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS rent_payments_paid_at_idx ON rent_payments(paid_at) WHERE paid_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS users_created_idx ON users(created_at);
CREATE INDEX IF NOT EXISTS apartments_published_idx ON apartments(published_at) WHERE published_at IS NOT NULL;
