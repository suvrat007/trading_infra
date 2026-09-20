import { pool } from '../db.js';
import { BACKTEST_WARMUP_BARS, MAX_BACKTEST_CANDLES } from '../constants/backtest.js';
import { INDICATOR_KEYS } from '../constants/indicators.js';
import { LOG_BACKTEST } from '../constants/logging.js';
import { SQL_CANDLE_RANGE_BOUNDS, SQL_SELECT_CANDLE_RANGE } from '../constants/sql.js';
import { getTimeframe } from '../constants/timeframes.js';
import { toNumericCandles } from '../utils/indicators/convert.js';
import { computeIndicators } from '../utils/indicators/registry.js';

/**
 * Loads a candle range and computes every indicator series ONCE over it.
 *
 * The live path recomputes 200 candles per candle to learn one value - 867us
 * each, measured. A backtest has the whole range up front, so each series is
 * computed once and read by index. Same maths, same registry, ~n times less of it.
 */

/** What is actually stored, so a request can be clamped instead of returning nothing. */
export const getAvailableRange = async (symbol, interval) => {
  const { rows } = await pool.query(SQL_CANDLE_RANGE_BOUNDS, [symbol, interval]);
  const [row] = rows;

  return {
    oldest: row?.oldest === null || row?.oldest === undefined ? null : Number(row.oldest),
    newest: row?.newest === null || row?.newest === undefined ? null : Number(row.newest),
    count: row?.count ?? 0,
  };
};

/**
 * @returns {{
 *   symbol, interval, candles, series, indicatorKeys,
 *   startIndex, warmupBars, from, to, indicatorAt
 * }}
 *
 * `candles` includes the warmup bars; `startIndex` is where the requested range
 * begins. Prices stay STRINGS - only the indicator maths sees numbers.
 */
export const loadBacktestData = async ({
  symbol,
  interval,
  from,
  to,
  warmupBars = BACKTEST_WARMUP_BARS,
}) => {
  const timeframe = getTimeframe(interval);
  if (!timeframe) throw new TypeError(`Unknown timeframe "${interval}"`);

  const available = await getAvailableRange(symbol, interval);
  if (available.count === 0) {
    throw new RangeError(`No ${interval} candles stored for ${symbol}`);
  }

  // Clamp rather than fail: asking for a year when three days exist should run
  // over three days, not error.
  //
  // With no `from`, start warmupBars AFTER the oldest candle rather than at it -
  // there is nothing before the oldest bar to warm up on, so starting there
  // means the first ~50 bars have null indicators and cannot trade.
  const defaultFrom = Math.min(available.oldest + warmupBars * timeframe.ms, available.newest);

  const rangeFrom = Math.max(Number(from ?? defaultFrom), available.oldest);
  const rangeTo = Math.min(Number(to ?? available.newest), available.newest);

  if (rangeFrom > rangeTo) {
    throw new RangeError(`Empty range: ${new Date(rangeFrom).toISOString()} is after ${new Date(rangeTo).toISOString()}`);
  }

  const loadFrom = rangeFrom - warmupBars * timeframe.ms;

  const { rows } = await pool.query(SQL_SELECT_CANDLE_RANGE, [symbol, interval, loadFrom, rangeTo]);

  if (rows.length > MAX_BACKTEST_CANDLES) {
    throw new RangeError(
      `Range holds ${rows.length} candles, over the ${MAX_BACKTEST_CANDLES} limit. Narrow the dates or raise MAX_BACKTEST_CANDLES.`
    );
  }

  const startIndex = rows.findIndex((row) => Number(row.open_time) >= rangeFrom);

  const startedAt = Date.now();
  const { series } = computeIndicators(toNumericCandles(rows));
  const computeMs = Date.now() - startedAt;

  console.log(
    `${LOG_BACKTEST} ${symbol} ${interval}: ${rows.length} candles ` +
    `(${startIndex} warmup), ${INDICATOR_KEYS.length} indicators in ${computeMs}ms`
  );

  return {
    symbol,
    interval,
    candles: rows,
    series,
    indicatorKeys: INDICATOR_KEYS,
    startIndex: startIndex === -1 ? rows.length : startIndex,
    warmupBars: startIndex === -1 ? rows.length : startIndex,
    from: rangeFrom,
    to: rangeTo,
    computeMs,

    /**
     * The scalar snapshot for one candle, built on demand.
     *
     * Materialising 200,000 of these up front would cost more memory than the
     * candles themselves; the strategy only ever holds one at a time.
     */
    indicatorAt(index) {
      const snapshot = {};
      for (const key of INDICATOR_KEYS) snapshot[key] = series[key]?.[index] ?? null;
      return snapshot;
    },
  };
};
