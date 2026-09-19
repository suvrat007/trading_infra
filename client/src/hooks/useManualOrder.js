import { useCallback, useState } from 'react';
import { placeOrder } from '../utils/api/orders.js';

/**
 * Places one hand-written order.
 *
 * A rejection is not an error: the server answers 200 with accepted:false and
 * a reason, so "no cash" and "network died" stay distinguishable in the UI.
 */
export const useManualOrder = () => {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const submit = useCallback(async ({ side, quantity }) => {
    setBusy(true);
    setResult(null);

    try {
      const { order } = await placeOrder({ side, quantity });
      setResult(order);
      return order;
    } catch (err) {
      setResult({ accepted: false, reason: err.code ?? 'REQUEST_FAILED', detail: err.message });
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  return { busy, result, submit };
};
