import { pool } from './db.js';
import { SYMBOL } from './constants/binance.js';
import { ACTIVE_TIMEFRAMES, getTimeframe, retentionFor } from './constants/timeframes.js';
import {
  HISTORY_MAX_REQUESTS,
  MAX_KLINES_PER_REQUEST,
  REQUEST_SPACING_MS,
} from './constants/backfill.js';
import { LOG_HISTORY } from './constants/logging.js';
import { SQL_CANDLE_BOUNDS, SQL_INSERT_CANDLE } from './constants/sql.js';
import { fetchKlines, restKlineToRow } from './utils/backfill/klines.js';
import { pruneSeries } from './retention.js';

/**
 * Extends history BACKWARDS until each series holds its target depth.
 *
 * `backfill.js` repairs holes between the oldest and newest rows we already
 * have; it has no reason to reach further back, and deliberately does not. So a
 * series seeded with 500 candles stays 500 deep forever. This walks backwards
 * from the oldest row instead, so the chart always opens on a full window.
 */

let running = false;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** SQL_CANDLE_BOUNDS names the count `total`; reading `count` silently gives
 *  NaN, and `NaN < target` is false, so the walk skips without saying why. */
const countFor = async (symbol, interval) => {
  const { rows: [bounds] } = await pool.query(SQL_CANDLE_BOUNDS, [symbol, interval]);

  return {
    count: Number(bounds?.total ?? 0),
    oldest: bounds?.oldest === null || bounds?.oldest === undefined ? null : Number(bounds.oldest),
  };
};

/**
 * Walk backwards one page at a time until the target is met, the exchange runs
 * out, or the request budget is spent.
 */
const deepen = async (symbol, interval, target) => {
  const { ms: intervalMs } = getTimeframe(interval);

  let { count, oldest } = await countFor(symbol, interval);
  let inserted = 0;
  let requests = 0;
  let exhausted = false;

  while (count + inserted < target && requests < HISTORY_MAX_REQUESTS) {
    if (oldest === null) break; // nothing stored yet; the gap backfill seeds it

    const endTime = Number(oldest) - 1;
    const startTime = endTime - MAX_KLINES_PER_REQUEST * intervalMs;

    const klines = await fetchKlines({ symbol, interval, startTime, endTime });
    requests += 1;

    // Binance returned nothing older: this is the start of the listing, and no
    // number of further requests will produce more.
    if (klines.length === 0) {
      exhausted = true;
      break;
    }

    let added = 0;
    for (const kline of klines) {
      const result = await pool.query(SQL_INSERT_CANDLE, restKlineToRow(kline, symbol, interval));
      if (result.rowCount > 0) added += 1;
    }

    inserted += added;
    oldest = Number(klines[0][0]);

    // Every row was already stored - walking further back would loop forever.
    if (added === 0) { exhausted = true; break; }

    await sleep(REQUEST_SPACING_MS);
  }

  // A page fetches up to 1,000, so the last one overshoots the target. Trim
  // unconditionally - an earlier run may have left an overshoot, and waiting for
  // the next live candle would be a whole day on 1d.
  await pruneSeries(symbol, interval);

  const final = await countFor(symbol, interval);

  return {
    interval,
    target,
    before: count,
    after: final.count,
    inserted,
    requests,
    exhausted,
    oldest: final.oldest,
  };
};

/**
 * Bring every active timeframe up to its retention cap.
 *
 * Sequential across timeframes, for the same reason the gap backfill is: each
 * page is a REST call, and firing five series in parallel invites a rate limit.
 */
export const backfillHistory = async ({
  symbol = SYMBOL,
  intervals = ACTIVE_TIMEFRAMES,
} = {}) => {
  if (running) {
    console.log(`${LOG_HISTORY} already running - skipping this trigger`);
    return { skipped: true, series: [] };
  }

  running = true;
  const startedAt = Date.now();
  const series = [];

  try {
    for (const interval of intervals) {
      const target = retentionFor(interval);

      try {
        const result = await deepen(symbol, interval, target);
        series.push(result);

        if (result.inserted > 0 || result.exhausted) {
          console.log(
            `${LOG_HISTORY} ${symbol} ${interval}: ${result.before} -> ${result.after} ` +
            `of ${target}${result.exhausted ? ' (exchange has no more)' : ''}`
          );
        }
      } catch (err) {
        console.error(`${LOG_HISTORY} ${symbol} ${interval} failed:`, err.message);
        series.push({ interval, target, failed: true, error: err.message });
      }
    }

    const added = series.reduce((sum, s) => sum + (s.inserted ?? 0), 0);
    console.log(`${LOG_HISTORY} deepened ${intervals.length} series, +${added} candle(s) in ${Date.now() - startedAt}ms`);

    return { series, inserted: added, elapsedMs: Date.now() - startedAt };
  } finally {
    running = false;
  }
};
