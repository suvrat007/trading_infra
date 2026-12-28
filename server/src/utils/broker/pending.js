/**
 * What to do with a signal waiting for its fill bar.
 *
 * Same rule as the backtest's NEXT_OPEN model: decided on the close of bar N,
 * filled at the open of bar N+1. If N+1 was never seen, the signal is dropped -
 * its price is gone, and filling late would be a trade nobody asked for.
 *
 * @returns {{action: 'wait'|'expire'}|{action: 'fill', price: string, openTime: number}}
 */
export const resolvePending = (pending, bar, intervalMs) => {
  if (bar.symbol !== pending.symbol || bar.interval !== pending.interval) return { action: 'wait' };

  const fillTime = Number(pending.openTime) + intervalMs;
  const barTime = Number(bar.open_time);

  if (barTime < fillTime) return { action: 'wait' };
  if (barTime > fillTime) return { action: 'expire' };
  return { action: 'fill', price: bar.open, openTime: barTime };
};
