import { API_BASE_URL, FETCH_TIMEOUT_MS } from '../../constants/api.js';

const request = async (path, { method = 'GET', body } = {}) => {
  const response = await fetch(new URL(path, API_BASE_URL), {
    method,
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const error = new Error(payload?.error?.message || `Request failed with ${response.status}`);
    error.code = payload?.error?.code;
    throw error;
  }

  return payload;
};

/** quantity null = spend whatever the cash affords, same as a strategy signal. */
export const placeOrder = ({ side, quantity = null }) =>
  request('/api/orders', { method: 'POST', body: { side, quantity } });

export const fetchQuote = () => request('/api/orders/quote');

/** Close one lot, whichever way it is held. */
export const closePosition = (lotId) =>
  request(`/api/positions/${encodeURIComponent(lotId)}/close`, { method: 'POST' });
