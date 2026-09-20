import { useCallback, useState } from 'react';
import { closePosition } from '../utils/api/orders.js';

/** Closes one lot. `closing` holds the lot id in flight, so only that row's
 *  button goes busy rather than the whole table. */
export const useClosePosition = () => {
  const [closing, setClosing] = useState(null);
  const [error, setError] = useState(null);

  const close = useCallback(async (lotId) => {
    setClosing(lotId);
    setError(null);

    try {
      const { order } = await closePosition(lotId);
      if (!order.accepted) setError(`${order.reason}: ${order.detail}`);
      return order;
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setClosing(null);
    }
  }, []);

  return { closing, error, close };
};
