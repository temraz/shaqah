-- A deal is only marked Won once the property manager uploads proof that Shaqah's commission was paid.
ALTER TABLE opportunities ADD COLUMN commission_proof JSONB;
