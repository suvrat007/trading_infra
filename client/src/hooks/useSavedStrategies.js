import { useCallback, useEffect, useState } from 'react';
import { listStrategies } from '../utils/api/strategies.js';

/** The saved-rule list, shared by the builder and the backtest panel. */
export function useSavedStrategies() {
  const [strategies, setStrategies] = useState([]);

  const refresh = useCallback(async () => {
    try {
      const { strategies: rows } = await listStrategies();
      setStrategies(rows);
    } catch {
      // The builder surfaces its own errors; a stale list here is not fatal.
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  return { strategies, refresh };
}
