-- Short positions.
--
-- `trades` already allowed side SELL, with a pnl check of (entry - exit) * qty
-- - short PnL. Only the open-position table was long-only, so this is the one
-- column that was missing. Existing rows are longs by definition.

BEGIN;

ALTER TABLE positions ADD COLUMN IF NOT EXISTS side varchar(4) NOT NULL DEFAULT 'BUY';

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'positions_side_valid') THEN
        ALTER TABLE positions ADD CONSTRAINT positions_side_valid CHECK (side IN ('BUY', 'SELL'));
    END IF;
END $$;

COMMIT;
