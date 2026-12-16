-- The court named in the jurisdiction clause, typed in by the parties (no default).
ALTER TABLE contracts ADD COLUMN court TEXT NOT NULL DEFAULT '';
