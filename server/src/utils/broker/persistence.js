import { pool } from '../../db.js';
import {
  SQL_DELETE_POSITION,
  SQL_INSERT_POSITION,
  SQL_INSERT_TRADE,
  SQL_LATEST_CLOSE,
  SQL_SELECT_ALL_TRADES,
  SQL_SELECT_POSITIONS,
  SQL_SELECT_TRADES,
} from '../../constants/sql.js';

/** Persistence for the broker's books. The broker itself stays I/O free. */

export const savePosition = async (position) => {
  const { rows } = await pool.query(SQL_INSERT_POSITION, [
    position.id,
    position.symbol,
    position.side,
    position.quantity,
    position.entryPrice,
    position.openedAt,
  ]);
  return rows[0]?.id ?? null;
};

/** Newest stored close for a symbol, or null if nothing is stored yet. */
export const latestClose = async (symbol) => {
  const { rows } = await pool.query(SQL_LATEST_CLOSE, [symbol]);
  return rows[0]?.close ?? null;
};

export const deletePosition = async (lotId) => {
  const { rowCount } = await pool.query(SQL_DELETE_POSITION, [lotId]);
  return rowCount;
};

/**
 * Close a position and record the trade ATOMICALLY.
 *
 * Two writes, one transaction. Restored cash is derived as
 * `starting - open cost basis + realized PnL`, so a crash between them would
 * drop the position from the cost basis without adding its PnL - the books
 * would silently be wrong by exactly that trade's profit.
 */
export const closePosition = async (lotId, trade) => {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // No row means it was already closed; recording it again would double the PnL.
    const { rowCount } = await client.query(SQL_DELETE_POSITION, [lotId]);
    if (rowCount === 0) throw new Error(`Lot ${lotId} is not open in the database`);

    const { rows } = await client.query(SQL_INSERT_TRADE, [
      trade.symbol,
      trade.side,
      trade.quantity,
      trade.entryPrice,
      trade.exitPrice,
      trade.pnl,
      trade.openedAt,
      trade.closedAt,
    ]);

    await client.query('COMMIT');
    return rows[0].id;
  } catch (err) {
    // On a dead connection this throws too, and would hide the real error.
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
};

/** Everything the broker needs to rebuild its state, oldest trade first. */
export const loadBooks = async () => {
  const [positions, trades] = await Promise.all([
    pool.query(SQL_SELECT_POSITIONS),
    pool.query(SQL_SELECT_ALL_TRADES),
  ]);

  return { positions: positions.rows, trades: trades.rows };
};

export const loadTrades = async (limit) => {
  const { rows } = await pool.query(SQL_SELECT_TRADES, [limit]);
  return rows;
};
