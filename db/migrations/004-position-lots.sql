-- Several open trades in the same market.
--
-- The broker's book is now a list of LOTS, not one row per symbol, so the
-- unique index on symbol has to go. `lot_id` is the broker's own key: it owns
-- the numbering the way it already owns trade ids, which keeps the broker free
-- of any knowledge of the database.

BEGIN;

ALTER TABLE positions ADD COLUMN IF NOT EXISTS lot_id bigint;

-- Existing rows become lot 1, 2, ... keeping whatever is currently open.
UPDATE positions SET lot_id = id WHERE lot_id IS NULL;

ALTER TABLE positions ALTER COLUMN lot_id SET NOT NULL;

DROP INDEX IF EXISTS positions_symbol_key;

CREATE UNIQUE INDEX IF NOT EXISTS positions_lot_id_key ON positions (lot_id);
CREATE INDEX IF NOT EXISTS positions_symbol_idx ON positions (symbol);

COMMIT;
