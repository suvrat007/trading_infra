import { API_BASE_URL } from '../../constants/api.js';

/** Backtests can take seconds; this timeout is deliberately its own. */
const BACKTEST_TIMEOUT_MS = 130_000;

const request = async (path, { method = 'GET', body, signal } = {}) => {
  const timeout = AbortSignal.timeout(BACKTEST_TIMEOUT_MS);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;

  const response = await fetch(new URL(path, API_BASE_URL), {
    method,
    signal: combined,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const error = new Error(payload?.error?.message || `Request failed with ${response.status}`);
    error.code = payload?.error?.code;
    error.details = payload?.error?.details ?? [];
    throw error;
  }

  return payload;
};

export const runBacktest = (params, signal) =>
  request('/api/backtest', { method: 'POST', body: params, signal });

export const listBacktests = (signal) => request('/api/backtest', { signal });
export const getBacktest = (id, signal) => request(`/api/backtest/${id}`, { signal });
