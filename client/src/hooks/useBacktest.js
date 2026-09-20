import { useCallback, useRef, useState } from 'react';
import { runBacktest } from '../utils/api/backtest.js';

/** One backtest at a time: state, errors, and the last result. */
export function useBacktest() {
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [running, setRunning] = useState(false);

  const abortRef = useRef(null);

  const run = useCallback(async (params) => {
    // Starting a second run abandons the first - its worker is still charged
    // for, but the UI must not show a stale answer.
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setRunning(true);
    setError(null);

    try {
      const payload = await runBacktest(params, controller.signal);
      setResult(payload);
      return payload;
    } catch (err) {
      if (err.name !== 'AbortError') setError(err.message);
      return null;
    } finally {
      if (!controller.signal.aborted) setRunning(false);
    }
  }, []);

  const clear = useCallback(() => { setResult(null); setError(null); }, []);

  return { result, error, running, run, clear };
}
