import { request } from './request.js';

/** Backtests can take seconds; this timeout is deliberately its own. */
const BACKTEST_TIMEOUT_MS = 130_000;

const post = (path, body, signal) =>
  request(path, { method: 'POST', body, signal, timeoutMs: BACKTEST_TIMEOUT_MS });

export const runBacktest = (params, signal) => post('/api/backtest', params, signal);
export const runWalkForward = (params, signal) => post('/api/backtest/walk-forward', params, signal);

export const listBacktests = (signal) => request('/api/backtest', { signal });
export const getBacktest = (id, signal) => request(`/api/backtest/${id}`, { signal });
