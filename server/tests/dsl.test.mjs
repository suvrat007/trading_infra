import test from 'node:test';
import assert from 'node:assert/strict';

import { COMPARE_OPS, MAX_TREE_DEPTH, MAX_TREE_NODES } from '../src/constants/dsl.js';
import { compileTree } from '../src/strategies/dsl/compile.js';
import { conditionKind, indicatorsIn, operandKind, paramsIn } from '../src/strategies/dsl/schema.js';
import { RuleStrategy } from '../src/strategies/RuleStrategy.js';
import { createStrategy } from '../src/utils/strategies/factory.js';
import { computeIndicators } from '../src/utils/indicators/registry.js';
import {
  assertValidStrategyDocument,
  validateStrategyDocument,
} from '../src/utils/strategies/dsl/validate.js';

const CANDLE = { symbol: 'BTCUSDT', interval: '1m', open: '99', high: '105', low: '95', close: '100', volume: '3' };

const doc = (overrides = {}) => ({
  name: 'Test', timeframe: '1m',
  entry: { cross: 'above', left: { indicator: 'ema9' }, right: { indicator: 'ema21' } },
  exit: { cross: 'below', left: { indicator: 'ema9' }, right: { indicator: 'ema21' } },
  ...overrides,
});

const codesFor = (document) => validateStrategyDocument(document).errors.map((e) => e.code);

// ---------------------------------------------------------------------------
// schema
// ---------------------------------------------------------------------------

test('conditionKind returns null for unknown and for ambiguous nodes', () => {
  assert.equal(conditionKind({ all: [] }), 'all');
  assert.equal(conditionKind({ nope: 1 }), null, 'unknown');
  assert.equal(conditionKind({ all: [], any: [] }), null, 'ambiguous is not silently resolved');
  assert.equal(conditionKind(null), null);
});

test('operandKind returns null for unknown and ambiguous operands', () => {
  assert.equal(operandKind({ indicator: 'ema9' }), 'indicator');
  assert.equal(operandKind({ indicator: 'ema9', const: 1 }), null);
  assert.equal(operandKind('ema9'), null);
});

test('indicatorsIn and paramsIn walk nested trees and de-duplicate', () => {
  const tree = { all: [
    { cross: 'above', left: { indicator: 'ema9' }, right: { indicator: 'ema21' } },
    { not: { compare: '<', left: { indicator: 'ema9' }, right: { param: 'x' } } },
  ]};

  assert.deepEqual(indicatorsIn(tree), ['ema9', 'ema21'], 'ema9 appears twice, listed once');
  assert.deepEqual(paramsIn(tree), ['x']);
});

// ---------------------------------------------------------------------------
// validator — rejections
// ---------------------------------------------------------------------------

test('a complete document validates', () => {
  assert.equal(validateStrategyDocument(doc()).valid, true);
});

test('rejects unknown indicators, naming the path', () => {
  const { valid, errors } = validateStrategyDocument(doc({
    entry: { compare: '>', left: { indicator: 'ema7' }, right: { const: 1 } },
  }));

  assert.equal(valid, false);
  assert.equal(errors[0].code, 'UNKNOWN_INDICATOR');
  assert.equal(errors[0].path, 'entry.left');
});

test('rejects unknown timeframes, node types, operators and directions', () => {
  assert.deepEqual(codesFor(doc({ timeframe: '3m' })), ['UNKNOWN_TIMEFRAME']);
  assert.deepEqual(codesFor(doc({ entry: { nope: 1 } })), ['UNKNOWN_NODE']);
  assert.deepEqual(codesFor(doc({ entry: { compare: '=~', left: { const: 1 }, right: { const: 2 } } })), ['BAD_OPERATOR']);
  assert.deepEqual(codesFor(doc({ entry: { cross: 'sideways', left: { indicator: 'ema9' }, right: { const: 1 } } })), ['BAD_DIRECTION']);
});

test('rejects unknown fields rather than ignoring them', () => {
  // A typo'd `timefrme` that was ignored would silently run the wrong timeframe.
  assert.deepEqual(codesFor({ ...doc(), timefrme: '1h' }), ['UNKNOWN_FIELD']);
});

test('rejects missing required fields', () => {
  assert.deepEqual(codesFor({}).sort(), ['MISSING_FIELD', 'MISSING_FIELD', 'MISSING_FIELD', 'MISSING_FIELD']);
});

test('rejects ambiguous nodes and empty logic lists', () => {
  assert.deepEqual(codesFor(doc({ entry: { all: [], any: [] } })), ['AMBIGUOUS_NODE']);
  assert.deepEqual(codesFor(doc({ entry: { all: [] } })), ['EMPTY_LIST']);
});

test('rejects bad operands', () => {
  assert.deepEqual(codesFor(doc({ entry: { compare: '>', left: { price: 'closing' }, right: { const: 1 } } })), ['UNKNOWN_PRICE_FIELD']);
  assert.deepEqual(codesFor(doc({ entry: { compare: '>', left: { const: 'x' }, right: { const: 1 } } })), ['BAD_VALUE']);
  assert.deepEqual(codesFor(doc({ entry: { compare: '>', left: { nope: 1 }, right: { const: 1 } } })), ['UNKNOWN_OPERAND']);
  assert.deepEqual(codesFor(doc({ entry: { compare: '>', left: { indicator: 'ema9' } } })), ['MISSING_FIELD']);
});

test('rejects a param that is not declared', () => {
  assert.deepEqual(
    codesFor(doc({ entry: { compare: '<', left: { indicator: 'rsi14' }, right: { param: 'nope' } } })),
    ['UNKNOWN_PARAM']
  );
});

test('rejects a cross between two constants, which can never fire', () => {
  assert.deepEqual(codesFor(doc({ entry: { cross: 'above', left: { const: 1 }, right: { const: 2 } } })), ['BAD_VALUE']);
});

test('collects every error, not just the first', () => {
  const { errors } = validateStrategyDocument(doc({
    entry: { all: [
      { compare: '>', left: { indicator: 'nope1' }, right: { indicator: 'nope2' } },
      { cross: 'above', left: { indicator: 'ema9' } },
    ]},
  }));

  assert.equal(errors.length, 3);
  assert.deepEqual(errors.map((e) => e.path), [
    'entry.all[0].left', 'entry.all[0].right', 'entry.all[1].right',
  ]);
});

test('deep nesting is rejected WITHOUT a stack overflow', () => {
  // The size check must be iterative: a recursive one would blow the stack
  // while deciding whether the tree was too deep.
  let deep = { compare: '>', left: { const: 1 }, right: { const: 2 } };
  for (let i = 0; i < 5000; i += 1) deep = { not: deep };

  assert.deepEqual(codesFor(doc({ entry: deep })), ['TOO_DEEP']);
});

test('too many nodes is rejected', () => {
  const rows = Array.from({ length: MAX_TREE_NODES + 5 }, () => ({
    compare: '>', left: { indicator: 'ema9' }, right: { const: 1 },
  }));

  assert.deepEqual(codesFor(doc({ entry: { all: rows } })), ['TOO_MANY_NODES']);
});

test('the depth limit is what the constant says', () => {
  const nest = (n) => {
    let node = { compare: '>', left: { indicator: 'ema9' }, right: { const: 1 } };
    for (let i = 0; i < n; i += 1) node = { not: node };
    return node;
  };

  assert.equal(validateStrategyDocument(doc({ entry: nest(MAX_TREE_DEPTH - 1) })).valid, true);
  assert.deepEqual(codesFor(doc({ entry: nest(MAX_TREE_DEPTH) })), ['TOO_DEEP']);
});

test('assertValidStrategyDocument throws with the path', () => {
  assert.throws(
    () => assertValidStrategyDocument(doc({ timeframe: 'nope' })),
    /invalid strategy at timeframe/
  );
});

// ---------------------------------------------------------------------------
// compiler — operators
// ---------------------------------------------------------------------------

test('every comparison operator behaves', () => {
  const expected = { '>': false, '<': true, '>=': false, '<=': true, '==': false, '!=': true };

  for (const op of COMPARE_OPS) {
    const tree = compileTree({ compare: op, left: { indicator: 'a' }, right: { const: 10 } });
    assert.equal(tree.evaluate(CANDLE, { a: 5 }), expected[op], `5 ${op} 10`);
  }
});

test('cross above and below', () => {
  for (const [direction, first, second] of [['above', 1, 9], ['below', 9, 1]]) {
    const tree = compileTree({ cross: direction, left: { indicator: 'a' }, right: { const: 5 } });
    assert.equal(tree.evaluate(CANDLE, { a: first }), false, 'first observation sets the side');
    assert.equal(tree.evaluate(CANDLE, { a: second }), true, `crossed ${direction}`);
    assert.equal(tree.evaluate(CANDLE, { a: second }), false, 'not a new cross');
  }
});

test('exactly equal is not a cross', () => {
  const tree = compileTree({ cross: 'above', left: { indicator: 'a' }, right: { const: 5 } });
  tree.evaluate(CANDLE, { a: 1 });
  assert.equal(tree.evaluate(CANDLE, { a: 5 }), false, 'touching is not crossing');
  assert.equal(tree.evaluate(CANDLE, { a: 1 }), false, 'separated the way it came');
  assert.equal(tree.evaluate(CANDLE, { a: 9 }), true);
});

test('all operand kinds resolve', () => {
  const tree = compileTree({ all: [
    { compare: '>', left: { indicator: 'a' }, right: { const: 1 } },
    { compare: '>', left: { price: 'close' }, right: { const: 50 } },
    { compare: '<', left: { indicator: 'a' }, right: { param: 'cap' } },
  ]}, { params: { cap: 100 } });

  assert.equal(tree.evaluate(CANDLE, { a: 50 }), true);
});

// ---------------------------------------------------------------------------
// compiler — three-valued logic and warmup
// ---------------------------------------------------------------------------

test('a missing indicator yields null, not false', () => {
  const tree = compileTree({ compare: '>', left: { indicator: 'a' }, right: { const: 1 } });
  assert.equal(tree.evaluate(CANDLE, {}), null);
  assert.equal(tree.evaluate(CANDLE, { a: null }), null);
  assert.equal(tree.evaluate(CANDLE, { a: NaN }), null, 'NaN is not a value');
});

test('all: false wins over unknown; any: true wins over unknown', () => {
  const all = compileTree({ all: [
    { compare: '>', left: { indicator: 'a' }, right: { const: 10 } },
    { compare: '>', left: { indicator: 'b' }, right: { const: 10 } },
  ]});

  assert.equal(all.evaluate(CANDLE, { a: 20, b: 20 }), true);
  assert.equal(all.evaluate(CANDLE, { a: 20 }), null, 'cannot decide yet');
  assert.equal(all.evaluate(CANDLE, { a: 1 }), false, 'already false, unknown cannot change it');

  const any = compileTree({ any: [
    { compare: '>', left: { indicator: 'a' }, right: { const: 10 } },
    { compare: '>', left: { indicator: 'b' }, right: { const: 10 } },
  ]});

  assert.equal(any.evaluate(CANDLE, { a: 20 }), true, 'already true');
  assert.equal(any.evaluate(CANDLE, { a: 1 }), null, 'cannot decide yet');
});

test('not propagates unknown', () => {
  const tree = compileTree({ not: { compare: '>', left: { indicator: 'a' }, right: { const: 10 } } });
  assert.equal(tree.evaluate(CANDLE, { a: 20 }), false);
  assert.equal(tree.evaluate(CANDLE, { a: 1 }), true);
  assert.equal(tree.evaluate(CANDLE, {}), null);
});

test('warmup does not advance the cross tracker', () => {
  const tree = compileTree({ cross: 'above', left: { indicator: 'a' }, right: { indicator: 'b' } });

  assert.equal(tree.evaluate(CANDLE, {}), null);
  assert.equal(tree.evaluate(CANDLE, {}), null);
  assert.equal(tree.evaluate(CANDLE, { a: 9, b: 1 }), false,
    'first REAL observation only sets the side — a warmup-advanced tracker would fire here');
  assert.equal(tree.evaluate(CANDLE, { a: 1, b: 9 }), false);
  assert.equal(tree.evaluate(CANDLE, { a: 9, b: 1 }), true);
});

test('PARTIAL warmup does not advance the tracker either', () => {
  // The real shape of warmup: ema9 has a value before ema21 does. If a missing
  // operand were treated as 0, the tracker would record "below" and the first
  // real observation would look like a cross.
  const tree = compileTree({ cross: 'above', left: { indicator: 'a' }, right: { indicator: 'b' } });

  assert.equal(tree.evaluate(CANDLE, { b: 5 }), null, 'left still warming up');
  assert.equal(tree.evaluate(CANDLE, { a: 9, b: 1 }), false,
    'this is the FIRST real observation — it sets the side and cannot be a cross');
  assert.equal(tree.evaluate(CANDLE, { a: 1, b: 9 }), false);
  assert.equal(tree.evaluate(CANDLE, { a: 9, b: 1 }), true, 'now it is a genuine cross');
});

test('reset clears cross state', () => {
  const tree = compileTree({ cross: 'above', left: { indicator: 'a' }, right: { const: 5 } });
  tree.evaluate(CANDLE, { a: 1 });
  tree.reset();
  assert.equal(tree.evaluate(CANDLE, { a: 9 }), false, 'cannot cross on the first observation after reset');
});

// ---------------------------------------------------------------------------
// compiler — independent state
// ---------------------------------------------------------------------------

test('two cross nodes in one tree keep separate state', () => {
  const tree = compileTree({ any: [
    { cross: 'above', left: { indicator: 'x' }, right: { indicator: 'y' } },
    { cross: 'above', left: { indicator: 'p' }, right: { indicator: 'q' } },
  ]}, { path: 'entry' });

  assert.deepEqual(tree.trackerPaths, ['entry.any[0]', 'entry.any[1]'], 'one tracker per node');

  // x below y, p above q
  assert.equal(tree.evaluate(CANDLE, { x: 1, y: 9, p: 9, q: 1 }), false);
  // x crosses above; p unchanged
  assert.equal(tree.evaluate(CANDLE, { x: 9, y: 1, p: 9, q: 1 }), true);
  // p crosses BELOW — neither node wants that, and x must not re-fire
  assert.equal(tree.evaluate(CANDLE, { x: 9, y: 1, p: 1, q: 9 }), false,
    'a shared tracker would make one node fire on the other node\'s crossing');
});

test('entry and exit trees hold separate trackers', () => {
  const strategy = new RuleStrategy(doc());
  strategy.onCandle(CANDLE, { ema9: 1, ema21: 9 }, { hasPosition: false });
  strategy.onCandle(CANDLE, { ema9: 9, ema21: 1 }, { hasPosition: false });

  // The exit tree saw both candles too, so it has a previous side to compare to.
  assert.equal(strategy.onCandle(CANDLE, { ema9: 1, ema21: 9 }, { hasPosition: true }), 'SELL');
});

// ---------------------------------------------------------------------------
// RuleStrategy
// ---------------------------------------------------------------------------

test('RuleStrategy reports its indicators and timeframe', () => {
  const strategy = new RuleStrategy(doc({ timeframe: '15m' }));
  assert.deepEqual(strategy.requiredIndicators().sort(), ['ema21', 'ema9']);
  assert.equal(strategy.timeframe, '15m');
  assert.equal(strategy.describe().timeframe, '15m');
});

test('RuleStrategy rejects an invalid document at construction', () => {
  assert.throws(() => new RuleStrategy(doc({ timeframe: 'nope' })), TypeError);
  assert.throws(() => new RuleStrategy({}), TypeError);
});

test('entry only fires when flat, exit only when holding', () => {
  const strategy = new RuleStrategy(doc());
  const cross = (a, b, holding) => strategy.onCandle(CANDLE, { ema9: a, ema21: b }, { hasPosition: holding });

  cross(1, 9, false);
  assert.equal(cross(9, 1, false), 'BUY', 'crossed up while flat');
  assert.equal(cross(1, 9, false), null, 'crossed down while flat — nothing to sell');

  const other = new RuleStrategy(doc());
  other.onCandle(CANDLE, { ema9: 1, ema21: 9 }, { hasPosition: true });
  assert.equal(other.onCandle(CANDLE, { ema9: 9, ema21: 1 }, { hasPosition: true }), null,
    'crossed up while holding — entry cannot fire');
});

test('the factory builds a rule but keeps it out of the built-in list', async () => {
  const { STRATEGY_NAMES } = await import('../src/utils/strategies/factory.js');
  assert.ok(!STRATEGY_NAMES.includes('rule'), 'rule takes a document, not tunable params');
  assert.ok(createStrategy('rule', doc()) instanceof RuleStrategy);
});

// ---------------------------------------------------------------------------
// parity with the hardcoded strategy
// ---------------------------------------------------------------------------

test('a rule document matches EMAStrategy over 200 candles of real indicators', () => {
  // Real indicator values, not hand-picked numbers: a sine wave so the EMAs
  // actually cross several times.
  const candles = Array.from({ length: 200 }, (_, i) => {
    const price = 100 + Math.sin(i / 9) * 8 + Math.sin(i / 31) * 4;
    return {
      symbol: 'BTCUSDT', interval: '1m', open_time: 1788725400000 + i * 60000,
      open: price, high: price + 1, low: price - 1, close: price, volume: 1,
    };
  });

  const { series } = computeIndicators(candles);

  const ema = createStrategy('ema', { fastPeriod: 9, slowPeriod: 21 });
  const rule = createStrategy('rule', doc());

  let emaHolding = false;
  let ruleHolding = false;
  let crossings = 0;

  for (let i = 0; i < candles.length; i += 1) {
    const indicators = { ema9: series.ema9[i], ema21: series.ema21[i] };
    const candle = { ...candles[i], close: String(candles[i].close) };

    // EMAStrategy is position-blind; the broker filters it. Apply the same
    // filter here so the two streams are comparable.
    const raw = ema.onCandle(candle, indicators);
    let emaSignal = null;
    if (raw === 'BUY' && !emaHolding) { emaSignal = 'BUY'; emaHolding = true; }
    else if (raw === 'SELL' && emaHolding) { emaSignal = 'SELL'; emaHolding = false; }

    const ruleSignal = rule.onCandle(candle, indicators, { hasPosition: ruleHolding });
    if (ruleSignal === 'BUY') ruleHolding = true;
    if (ruleSignal === 'SELL') ruleHolding = false;

    assert.equal(ruleSignal, emaSignal, `candle ${i}: rule and EMAStrategy disagree`);
    if (ruleSignal) crossings += 1;
  }

  assert.ok(crossings >= 4, `expected several crossings, got ${crossings}`);
});
