import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { BACKTEST_TIMEOUT_MS } from '../../constants/backtest.js';

const WORKER_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../backtest/worker.js'
);

/** Runs one backtest in a worker and resolves with its payload. */
export const spawnBacktest = (params) => new Promise((resolve, reject) => {
  const worker = new Worker(WORKER_PATH, { workerData: params });

  // A worker that never answers must not leak a thread and a pg pool.
  const timer = setTimeout(() => {
    worker.terminate();
    reject(new Error(`Backtest exceeded ${BACKTEST_TIMEOUT_MS / 1000}s and was cancelled`));
  }, BACKTEST_TIMEOUT_MS);
  timer.unref();

  const finish = (fn, value) => { clearTimeout(timer); fn(value); };

  worker.on('message', (message) => {
    if (message.ok) finish(resolve, message.payload);
    else finish(reject, Object.assign(new Error(message.error), { kind: message.kind }));
  });

  worker.on('error', (err) => finish(reject, err));

  worker.on('exit', (code) => {
    if (code !== 0) finish(reject, new Error(`Backtest worker exited with code ${code}`));
  });
});
