import test from 'node:test';
import assert from 'node:assert/strict';

import { expandGrid, walkForward } from '../src/backtest/walkForward.js';

const MIN = 60_000;

const DOCUMENT = {
  name: 'rsi', timeframe: '1m', params: { low: 30, high: 70 },
  entry: { compare: '<', left: { indicator: 'rsi14' }, right: { param: 'low' } },
  exit: { compare: '>', left: { indicator: 'rsi14' }, right: { param: 'high' } },
};

/** Price and RSI move together on a cycle, so buying low RSI pays. */
const makeData = (bars, startIndex = 0) => {
  const wave = (i) => Math.sin(i / 8);
  const candles = Array.from({ length: bars }, (_, i) => ({
    symbol: 'TESTUSDT', interval: '1m', open_time: i * MIN,
    open: (100 + 10 * wave(i)).toFixed(2), close: (100 + 10 * wave(i + 1)).toFixed(2),
  }));

  return {
    symbol: 'TESTUSDT', interval: '1m', candles, startIndex,
    indicatorAt: (i) => {
      assert.ok(i < bars, 'never reads past the data');
      return { rsi14: 50 + 40 * wave(i) };
    },
  };
};

const run = (options) => walkForward({
  document: DOCUMENT, startingBalance: '10000', feeBps: 0, slippageBps: 0, objective: 'return', ...options,
});

test('expandGrid: every combination, and one empty candidate for no grid', () => {
  assert.equal(expandGrid({ a: [1, 2], b: [3, 4, 5] }).length, 6);
  assert.deepEqual(expandGrid({}), [{}]);
});

test('walkForward: each test window directly follows its training window', () => {
  const { folds } = run({ data: makeData(1000, 100), grid: { low: [20, 30] }, trainBars: 300, testBars: 100 });

  assert.equal(folds.length, 6);
  for (const [i, fold] of folds.entries()) {
    assert.equal(fold.testFrom, fold.trainTo + MIN);
    if (i > 0) assert.equal(fold.testFrom, folds[i - 1].testTo + MIN);
  }
});

test('walkForward: picks settings that trade over ones that never can', () => {
  const { folds, summary } = run({ data: makeData(1000), grid: { low: [-1, 30] }, trainBars: 300, testBars: 100 });

  assert.ok(folds.every((fold) => fold.chosen.low === 30));
  assert.ok(summary.outOfSampleReturnPercent > 0);
  assert.ok(summary.efficiency > 0);
});

test('walkForward: efficiency is null when nothing was made in-sample', () => {
  const { summary } = run({ data: makeData(1000), grid: { low: [-1] }, trainBars: 300, testBars: 100 });
  assert.equal(summary.efficiency, null);
});

test('walkForward: refuses too little data and too much work, saying which', () => {
  assert.throws(() => run({ data: makeData(200), trainBars: 300, testBars: 100 }), /candles available/);
  assert.throws(
    () => run({
      data: makeData(5000),
      grid: { low: Array.from({ length: 200 }, (_, i) => i) },
      trainBars: 300, testBars: 20,
    }),
    /Too much work/
  );
});
