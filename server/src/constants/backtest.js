import './env.js';

/** Refuse a range that would not fit in memory, rather than dying mid-run. */
export const MAX_BACKTEST_CANDLES = Number(process.env.MAX_BACKTEST_CANDLES || 200_000);

/**
 * Bars loaded BEFORE the requested range so indicators are warm at its first
 * candle. Without it the first ~50 bars of every backtest are dead.
 */
export const BACKTEST_WARMUP_BARS = 250;

/**
 * Trading costs in basis points (1 bp = 0.01%), per side.
 *
 * 10 bps is Binance spot taker. A backtest without these is fiction: a strategy
 * trading 200 times a year gives up roughly 4% of capital to fees alone.
 */
export const DEFAULT_FEE_BPS = Number(process.env.BACKTEST_FEE_BPS ?? 10);

/** How far the fill drifts against you. Real for anything but a tiny order. */
export const DEFAULT_SLIPPAGE_BPS = Number(process.env.BACKTEST_SLIPPAGE_BPS ?? 5);

/** Completed runs kept in memory for GET /api/backtest/:id. */
export const BACKTEST_HISTORY = 20;

/** A worker that has not answered by now is killed rather than left running. */
export const BACKTEST_TIMEOUT_MS = 120_000;

/**
 * Equity points returned over HTTP. A 200,000-candle run has a point per
 * candle; sending them all would be a ~5 MB response no chart can draw.
 * Downsampled for transport only - metrics are computed on the full curve.
 */
export const EQUITY_POINTS_MAX = 2_000;
