import './env.js';
import { COLD_START_CANDLES } from './backfill.js';
import { MAX_CANDLE_LIMIT } from './candles.js';
import { INDICATOR_LOOKBACK, INDICATOR_WARMUP } from './indicators.js';
import { RETENTION_BY_TIMEFRAME } from './timeframes.js';

export const RETENTION_ENABLED = process.env.RETENTION_ENABLED !== 'false';

/**
 * Below this the system breaks rather than merely losing history: indicators
 * need their lookback plus warmup, REST can be asked for MAX_CANDLE_LIMIT, and
 * a cold start seeds COLD_START_CANDLES.
 */
export const MIN_SAFE_RETENTION = Math.max(
  INDICATOR_LOOKBACK + INDICATOR_WARMUP,
  MAX_CANDLE_LIMIT,
  COLD_START_CANDLES
);

// Caps are per timeframe (constants/timeframes.js); the floor holds for each.
// Checked at boot rather than on first prune: a too-small cap silently starves
// indicators, and the symptom (a strategy that never fires) points nowhere near
// the cause.
if (RETENTION_ENABLED) {
  for (const [timeframe, cap] of Object.entries(RETENTION_BY_TIMEFRAME)) {
    if (cap < MIN_SAFE_RETENTION) {
      throw new RangeError(
        `RETENTION_BY_TIMEFRAME["${timeframe}"] is ${cap}, below the minimum ` +
        `${MIN_SAFE_RETENTION} the system needs. See constants/timeframes.js.`
      );
    }
  }
}
