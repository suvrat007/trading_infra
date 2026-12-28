import { useCallback, useRef, useState } from 'react';
import { runBacktest, runWalkForward } from '../utils/api/backtest.js';

/** One run at a time: state, errors, and the last result. `send` makes the call. */
const useRun = (send) => {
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
      const payload = await send(params, controller.signal);
      setResult(payload);
      return payload;
    } catch (err) {
      if (err.name !== 'AbortError') setError(err.message);
      return null;
    } finally {
      if (!controller.signal.aborted) setRunning(false);
    }
  }, [send]);

  const clear = useCallback(() => { setResult(null); setError(null); }, []);

  return { result, error, running, run, clear };
};

export const useBacktest = () => useRun(runBacktest);
export const useWalkForward = () => useRun(runWalkForward);
