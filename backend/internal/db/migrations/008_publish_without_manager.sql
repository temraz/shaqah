-- Published apartments show to tenants right away; "needs a property manager" is now simply broker_id IS NULL.
UPDATE apartments SET status = 'listed' WHERE status = 'awaiting_broker';
CREATE INDEX IF NOT EXISTS apartments_unassigned_idx ON apartments(created_at DESC) WHERE broker_id IS NULL AND status IN ('listed', 'rented', 'paused');
