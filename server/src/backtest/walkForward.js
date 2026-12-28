import { runBacktest } from './run.js';
import { summarise } from './metrics.js';
import { RuleStrategy } from '../strategies/RuleStrategy.js';
import {
  BACKTEST_WARMUP_BARS,
  WALK_FORWARD_MAX_BAR_RUNS,
  WALK_FORWARD_TEST_BARS,
  WALK_FORWARD_TRAIN_BARS,
} from '../constants/backtest.js';

/**
 * Walk-forward validation.
 *
 * Try enough parameter combinations and something always wins on any given
 * data. That result is memorised noise, not an edge. Walk-forward asks the
 * only question that matters: does the winner on one window still work on the
 * NEXT one, which it has never seen?
 *
 * Each fold optimises on `train` bars, then evaluates the winner on the
 * following `test` bars, and the window slides forward. In-sample results are
 * reported alongside out-of-sample precisely so the gap between them is visible
 * - that gap IS the overfitting.
 */

/** Every combination of the candidate values, as parameter objects. */
export const expandGrid = (grid) => {
  const names = Object.keys(grid);
  if (names.length === 0) return [{}];

  return names.reduce(
    (combinations, name) =>
      combinations.flatMap((base) => grid[name].map((value) => ({ ...base, [name]: value }))),
    [{}]
  );
};

/**
 * A slice of a loaded range that still looks like one to runBacktest.
 *
 * Carries a fixed warmup, not everything back to bar 0 - replaying the whole
 * past for each fold made the cost quadratic in the range.
 */
const sliceData = (data, fromIndex, toIndex) => {
  const offset = Math.max(0, fromIndex - BACKTEST_WARMUP_BARS);
  const candles = data.candles.slice(offset, toIndex);

  return {
    ...data,
    candles,
    startIndex: fromIndex - offset,
    from: Number(data.candles[fromIndex].open_time),
    to: Number(candles.at(-1).open_time),
    // Series are indexed against the FULL candle array.
    indicatorAt: (index) => data.indicatorAt(index + offset),
  };
};

const scoreOf = (metrics, objective) => {
  if (objective === 'sharpe') return metrics.sharpe;
  if (objective === 'profitFactor') return Number.isFinite(metrics.profitFactor) ? metrics.profitFactor : 0;
  return metrics.totalReturnPercent;
};

/**
 * @param {object} options.data        a loaded range
 * @param {object} options.document    the rule document; params are overridden per candidate
 * @param {object} options.grid        { paramName: [values] }
 * @param {number} options.trainBars   bars to optimise on
 * @param {number} options.testBars    bars to evaluate on
 * @param {string} options.objective   'return' | 'sharpe' | 'profitFactor'
 */
export const walkForward = ({
  data,
  document,
  grid = {},
  trainBars = WALK_FORWARD_TRAIN_BARS,
  testBars = WALK_FORWARD_TEST_BARS,
  objective = 'sharpe',
  startingBalance,
  feeBps,
  slippageBps,
  fillModel,
}) => {
  const candidates = expandGrid(grid);
  const total = data.candles.length;

  const available = total - data.startIndex;
  const foldCount = Math.floor((available - trainBars) / testBars);

  if (foldCount < 1) {
    throw new RangeError(
      `${available} candles available, but one fold needs ${trainBars + testBars} ` +
      `(${trainBars} train + ${testBars} test). Use smaller windows or a shorter timeframe.`
    );
  }

  const barsPerFold = candidates.length * (trainBars + BACKTEST_WARMUP_BARS) + testBars + BACKTEST_WARMUP_BARS;
  if (foldCount * barsPerFold > WALK_FORWARD_MAX_BAR_RUNS) {
    throw new RangeError(
      `Too much work: ${foldCount} folds x ${candidates.length} combinations. ` +
      'Try fewer values, a larger test window, or a longer timeframe.'
    );
  }

  const runOn = (slice, params) => {
    const strategy = new RuleStrategy({ ...document, params: { ...document.params, ...params } });
    const result = runBacktest({ data: slice, strategy, startingBalance, feeBps, slippageBps, fillModel });
    return { result, metrics: summarise(result) };
  };

  const folds = [];

  // The first fold can only begin once there is a full training window after
  // the warmup bars, or it would be optimising on indicators that are null.
  for (let trainStart = data.startIndex; trainStart + trainBars + testBars <= total; trainStart += testBars) {
    const trainEnd = trainStart + trainBars;
    const testEnd = Math.min(trainEnd + testBars, total);

    const trainSlice = sliceData(data, trainStart, trainEnd);

    let best = null;

    for (const params of candidates) {
      const { metrics } = runOn(trainSlice, params);
      const score = scoreOf(metrics, objective);

      if (best === null || score > best.score) best = { params, score, metrics };
    }

    // The winner meets data it has never seen.
    const testSlice = sliceData(data, trainEnd, testEnd);
    const { metrics: outOfSample } = runOn(testSlice, best.params);

    folds.push({
      trainFrom: Number(data.candles[trainStart].open_time),
      trainTo: Number(data.candles[trainEnd - 1].open_time),
      testFrom: Number(data.candles[trainEnd].open_time),
      testTo: Number(data.candles[testEnd - 1].open_time),
      chosen: best.params,
      inSample: {
        score: best.score,
        returnPercent: best.metrics.totalReturnPercent,
        sharpe: best.metrics.sharpe,
        trades: best.metrics.tradeCount,
      },
      outOfSample: {
        score: scoreOf(outOfSample, objective),
        returnPercent: outOfSample.totalReturnPercent,
        sharpe: outOfSample.sharpe,
        trades: outOfSample.tradeCount,
        maxDrawdownPercent: outOfSample.maxDrawdown.percent,
      },
    });
  }

  const mean = (values) => (values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length);

  const inSampleReturn = mean(folds.map((f) => f.inSample.returnPercent));
  const outOfSampleReturn = mean(folds.map((f) => f.outOfSample.returnPercent));

  return {
    folds,
    candidates: candidates.length,
    objective,
    trainBars,
    testBars,
    summary: {
      foldCount: folds.length,
      inSampleReturnPercent: inSampleReturn,
      outOfSampleReturnPercent: outOfSampleReturn,

      /**
       * How much of the in-sample result survived contact with unseen data.
       * Near 1 means the edge is real; near 0 or negative means the optimiser
       * was fitting noise. Null when nothing was made in-sample: a loss divided
       * by a loss is positive and would read as success.
       */
      efficiency: inSampleReturn > 0 ? outOfSampleReturn / inSampleReturn : null,

      outOfSampleWinRate: folds.length === 0
        ? 0
        : (folds.filter((f) => f.outOfSample.returnPercent > 0).length / folds.length) * 100,
    },
  };
};
