export const API_BASE_URL = import.meta.env?.VITE_API_BASE_URL || 'http://localhost:4000';
export const CANDLES_ENDPOINT = '/api/candles';
export const TIMEFRAMES_ENDPOINT = '/api/timeframes';

export const DEFAULT_SYMBOL = 'BTCUSDT';

/**
 * Only a fallback for the first render, before /api/timeframes answers.
 *
 * The real list — and which one is default — comes from the server, so this is
 * never the thing that decides what is shown.
 */
export const DEFAULT_INTERVAL = '1m';
/** A full window. The server caps at MAX_CANDLE_LIMIT and returns what exists. */
export const DEFAULT_LIMIT = 5_000;

// Abort a stalled fetch rather than leaving the UI on a spinner forever.
export const FETCH_TIMEOUT_MS = 10_000;

/**
 * How long to wait after detecting a gap before repairing it from REST.
 *
 * Debounced rather than immediate: a flaky connection produces several gaps in
 * quick succession, and one refetch after things settle beats one per gap. Long
 * enough to coalesce a burst, short enough that the hole is not visible for long.
 */
export const GAP_REFETCH_DEBOUNCE_MS = 1_500;
