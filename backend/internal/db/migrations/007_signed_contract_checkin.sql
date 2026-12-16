-- The signed lease (scan or PDF) uploaded by the property manager; required to close the deal.
ALTER TABLE contracts ADD COLUMN signed_files JSONB NOT NULL DEFAULT '[]';
ALTER TABLE contracts ADD COLUMN signed_at TIMESTAMPTZ;
-- Move-in report: each room/area's condition, notes and photos, printed as annex 2 and signed with the lease.
ALTER TABLE contracts ADD COLUMN checkin JSONB NOT NULL DEFAULT '[]';
