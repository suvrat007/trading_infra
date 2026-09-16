import { randomUUID } from 'node:crypto';
import { BACKTEST_HISTORY } from '../constants/backtest.js';

/** Completed runs, bounded. Deliberately in memory — a backtest is reproducible. */
const runs = new Map();

export const saveRun = (payload) => {
  const id = randomUUID();
  runs.set(id, { id, completedAt: Date.now(), ...payload });

  while (runs.size > BACKTEST_HISTORY) runs.delete(runs.keys().next().value);

  return id;
};

export const getRun = (id) => runs.get(id) ?? null;

export const listRuns = () => [...runs.values()].map((run) => ({
  id: run.id,
  completedAt: run.completedAt,
  symbol: run.symbol,
  interval: run.interval,
  strategy: run.strategy?.name ?? null,
  netProfit: run.metrics?.netProfit ?? null,
  totalReturnPercent: run.metrics?.totalReturnPercent ?? null,
  tradeCount: run.metrics?.tradeCount ?? 0,
})).reverse();
