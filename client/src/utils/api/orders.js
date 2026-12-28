import { request } from './request.js';

/** quantity null = spend whatever the cash affords, same as a strategy signal. */
export const placeOrder = ({ side, quantity = null }) =>
  request('/api/orders', { method: 'POST', body: { side, quantity } });

export const fetchQuote = () => request('/api/orders/quote');

/** Close one lot, whichever way it is held. */
export const closePosition = (lotId) =>
  request(`/api/positions/${encodeURIComponent(lotId)}/close`, { method: 'POST' });
