import test from 'node:test';
import assert from 'node:assert/strict';

import { PaperBroker } from '../src/PaperBroker.js';
import { applyCosts } from '../src/backtest/costs.js';
import { runBacktest } from '../src/backtest/run.js';
import { SIDE } from '../src/constants/broker.js';
import { EMAStrategy } from '../src/strategies/EMAStrategy.js';
import { RSIStrategy } from '../src/strategies/RSIStrategy.js';
import { createExecutor } from '../src/utils/broker/executor.js';
import { resolvePending } from '../src/utils/broker/pending.js';
import { assertEngineSupports, engineSupports } from '../src/utils/engine/support.js';

const SYMBOL = 'TESTUSDT';
const MIN = 60_000;
const ok = async () => {};

// --- plan / commit ----------------------------------------------------------

test('planOrder: changes nothing until commit', () => {
  const broker = new PaperBroker({ startingBalance: '10000' });
  const before = broker.getSummary();

  const { result, commit } = broker.planOrder(SIDE.BUY, '2000', SYMBOL);
  assert.equal(result.accepted, true);
  assert.equal(result.balance, '0.00000000', 'reports the balance after the fill');
  assert.deepEqual(broker.getSummary(), before);

  commit();
  assert.equal(broker.getBalance(), '0.00000000');
  assert.equal(broker.getPositions().length, 1);
});

test('planCloseLot: changes nothing until commit', () => {
  const broker = new PaperBroker({ startingBalance: '10000' });
  const { position } = broker.executeOrder(SIDE.BUY, '2000', SYMBOL);

  const { result, commit } = broker.planCloseLot(position.id, '2100');
  assert.equal(result.trade.pnl, '500.00000000');
  assert.equal(broker.getTrades().length, 0);
  assert.equal(broker.getPositions().length, 1);

  commit();
  assert.equal(broker.getTrades().length, 1);
  assert.equal(broker.getBalance(), '10500.00000000');
});

// --- executor ---------------------------------------------------------------

test('executor: a failed save leaves the book alone and reloads before the next order', async () => {
  const broker = new PaperBroker({ startingBalance: '10000' });
  let fail = true;
  let reloads = 0;

  const executor = createExecutor({
    persist: async () => { if (fail) throw new Error('db down'); },
    reload: async () => { reloads += 1; },
  });
  const buy = () => executor.execute(() => broker.planOrder(SIDE.BUY, '2000', SYMBOL));

  await assert.rejects(buy(), /db down/);
  assert.equal(broker.getBalance(), '10000.00000000');
  assert.equal(broker.getPositions().length, 0);

  fail = false;
  assert.equal((await buy()).accepted, true, 'the queue survives a failure');
  assert.equal(reloads, 1);

  await executor.execute(() => broker.planOrder(SIDE.SELL, '2000', SYMBOL));
  assert.equal(reloads, 1, 'only once per failure');
});

test('executor: refuses to trade while the reload itself fails', async () => {
  const broker = new PaperBroker({ startingBalance: '10000' });
  const down = async () => { throw new Error('db down'); };
  const executor = createExecutor({ persist: down, reload: down });

  await assert.rejects(executor.execute(() => broker.planOrder(SIDE.BUY, '2000', SYMBOL)));
  await assert.rejects(executor.execute(() => assert.fail('must not plan on a suspect book')), /db down/);
});

test('executor: simultaneous orders cannot spend the same cash twice', async () => {
  const broker = new PaperBroker({ startingBalance: '10000' });
  const slow = () => new Promise((resolve) => setTimeout(resolve, 5));
  const executor = createExecutor({ persist: slow, reload: ok });
  const buy = () => executor.execute(
    () => broker.planOrder(SIDE.BUY, '2000', SYMBOL, { quantity: 4, manual: true })
  );

  const results = await Promise.all([buy(), buy()]);
  assert.deepEqual(results.map((r) => r.accepted), [true, false]);
  assert.equal(broker.getBalance(), '2000.00000000');
});

test('executor: a rejected order is never saved', async () => {
  const broker = new PaperBroker({ startingBalance: '1' });
  const executor = createExecutor({ persist: async () => assert.fail('saved a rejection'), reload: ok });

  const result = await executor.execute(() => broker.planOrder(SIDE.BUY, '2000', SYMBOL));
  assert.equal(result.accepted, false);
});

// --- next-open fills --------------------------------------------------------

const pending = { signal: SIDE.BUY, symbol: SYMBOL, interval: '1m', openTime: 10 * MIN };
const bar = (n, extra = {}) => ({ symbol: SYMBOL, interval: '1m', open_time: n * MIN, open: `${n}`, ...extra });

test('resolvePending: fills at the open of the bar after the signal', () => {
  assert.deepEqual(resolvePending(pending, bar(11), MIN), { action: 'fill', price: '11', openTime: 11 * MIN });
});

test('resolvePending: waits on the signal bar, other timeframes and other symbols', () => {
  assert.equal(resolvePending(pending, bar(10), MIN).action, 'wait');
  assert.equal(resolvePending(pending, bar(11, { interval: '5m' }), MIN).action, 'wait');
  assert.equal(resolvePending(pending, bar(11, { symbol: 'OTHER' }), MIN).action, 'wait');
});

test('resolvePending: a missed fill bar drops the signal', () => {
  assert.equal(resolvePending(pending, bar(12), MIN).action, 'expire');
});

test('live fills match a backtest over the same candles', async () => {
  const fast = [10, 10, 25, 26, 15, 14, 28, 29, 12, 11];
  const candles = fast.map((_, i) => ({
    symbol: SYMBOL, interval: '1m', open_time: i * MIN, open: `${100 + i * 3}`, close: `${101 + i * 3}`,
  }));
  const indicatorAt = (i) => ({ ema9: fast[i], ema21: 20 });

  const backtest = runBacktest({
    data: { symbol: SYMBOL, interval: '1m', candles, startIndex: 0, indicatorAt },
    strategy: new EMAStrategy(), startingBalance: '10000', feeBps: 10, slippageBps: 5,
  });

  // The live path: strategy on the close, filled by the next bar.
  const broker = new PaperBroker({ startingBalance: '10000' });
  const executor = createExecutor({ persist: ok, reload: ok });
  const strategy = new EMAStrategy();
  let waiting = null;

  for (const [i, candle] of candles.entries()) {
    if (waiting) {
      const outcome = resolvePending(waiting, candle, MIN);
      const { signal } = waiting;
      assert.equal(outcome.action, 'fill');
      await executor.execute(() => broker.planOrder(signal, applyCosts(outcome.price, signal, 15), SYMBOL));
      waiting = null;
    }
    const signal = strategy.onCandle(candle, indicatorAt(i));
    if (signal) waiting = { signal, symbol: SYMBOL, interval: '1m', openTime: candle.open_time };
  }

  const prices = (trades) => trades.map((t) => [t.quantity, t.entryPrice, t.exitPrice, t.pnl]);
  assert.equal(backtest.trades.length, 2);
  assert.deepEqual(prices(broker.getTrades()), prices(backtest.trades));
});

// --- C++ engine guard -------------------------------------------------------

test('engineSupports: only the EMA periods the engine was started with', () => {
  assert.equal(engineSupports(new EMAStrategy()), true);
  assert.equal(engineSupports(new EMAStrategy({ fastPeriod: 20, slowPeriod: 50 })), false);
  assert.equal(engineSupports(new RSIStrategy()), false);
  assert.throws(() => assertEngineSupports(new RSIStrategy()), /can only trade EMA 9\/21/);
});
