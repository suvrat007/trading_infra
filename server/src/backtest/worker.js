import { parentPort, workerData } from 'node:worker_threads';
import { pool } from '../db.js';
import { createStrategy } from '../utils/strategies/factory.js';
import { loadBacktestData } from './loader.js';
import { runBacktest } from './run.js';
import { buyAndHold, summarise } from './metrics.js';
import { walkForward } from './walkForward.js';
import { EQUITY_POINTS_MAX } from '../constants/backtest.js';

/**
 * Runs one backtest, or one walk-forward (`mode`), off the main thread.
 *
 * Loading 200,000 candles and computing 29 indicator series takes seconds of
 * straight CPU. On the main thread that stalls candle ingestion, the WebSocket
 * and every REST request for the duration.
 *
 * This thread opens its own pool - a pg pool cannot cross a worker boundary.
 */

/** Every Nth point, so the shape survives but the payload does not explode. */
const downsample = (points, max = EQUITY_POINTS_MAX) => {
  if (points.length <= max) return points;

  const step = Math.ceil(points.length / max);
  const out = points.filter((_, i) => i % step === 0);

  // Always keep the last point: the final equity is the number people read.
  if (out.at(-1) !== points.at(-1)) out.push(points.at(-1));
  return out;
};

const runWalkForward = async () => {
  const { document, symbol, interval, from, to, ...options } = workerData;
  const data = await loadBacktestData({ symbol, interval, from, to });

  const startedAt = Date.now();
  const result = walkForward({ ...options, data, document });

  return { symbol, interval, from: data.from, to: data.to, elapsedMs: Date.now() - startedAt, ...result };
};

const runSingle = async () => {
  const { document, symbol, interval, from, to, startingBalance, feeBps, slippageBps, fillModel } = workerData;

  const data = await loadBacktestData({
    symbol,
    interval: interval ?? document.timeframe,
    from,
    to,
  });

  const strategy = createStrategy('rule', document);

  const result = runBacktest({ data, strategy, startingBalance, feeBps, slippageBps, fillModel });
  const metrics = summarise(result);
  const benchmark = buyAndHold(result, data.candles, data.startIndex);

  // The hold curve bar by bar, so the chart can show what doing nothing looked
  // like rather than only its end point.
  const benchmarkEquity = benchmark && benchmark.units > 0
    ? data.candles.slice(data.startIndex).map((candle, i) => ({
        time: Number(candle.open_time),
        equity: Number(result.startingBalance)
          + (Number(candle.close) - Number(benchmark.entryPrice)) * benchmark.units,
        index: i,
      }))
    : [];

  // The bars the backtest actually traded, so the client can draw the trades on
  // price rather than listing them. OHLC only - the indicator series would
  // double the payload and the chart does not draw them here.
  const priceCandles = downsample(
    data.candles.slice(data.startIndex).map((candle) => ({
      time: Number(candle.open_time),
      open: Number(candle.open),
      high: Number(candle.high),
      low: Number(candle.low),
      close: Number(candle.close),
    }))
  );

  return {
    symbol: result.symbol,
    interval: result.interval,
    strategy: result.strategy,
    from: result.from,
    to: result.to,
    candlesEvaluated: result.candlesEvaluated,
    warmupBars: result.warmupBars,
    elapsedMs: result.elapsedMs,
    loadMs: data.computeMs,
    warnings: result.warnings,
    metrics,
    benchmark,
    trades: result.trades,
    signals: result.signals,
    rejections: result.rejections.slice(0, 50),
    equity: downsample(result.equity),
    benchmarkEquity: downsample(benchmarkEquity),
    equityPoints: result.equity.length,
    candles: priceCandles,
  };
};

const main = workerData.mode === 'walk-forward' ? runWalkForward : runSingle;

main()
  .then((payload) => parentPort.postMessage({ ok: true, payload }))
  .catch((err) => parentPort.postMessage({ ok: false, error: err.message, kind: err.constructor.name }))
  .finally(() => pool.end().catch(() => {}));
