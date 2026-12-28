import { PaperBroker } from '../PaperBroker.js';
import { STARTING_BALANCE } from '../constants/broker.js';
import { LOG_BACKTEST } from '../constants/logging.js';
import { DEFAULT_FILL_MODEL, isKnownFillModel, resolveFill } from './fills.js';
import { applyCosts, costOf } from './costs.js';
import { DEFAULT_FEE_BPS, DEFAULT_SLIPPAGE_BPS } from '../constants/backtest.js';
import { formatMoney } from '../utils/broker/money.js';

/**
 * Replays a loaded range through a strategy against a FRESH broker.
 *
 * Deterministic: same data + same strategy -> byte-identical output. Nothing
 * here reads the wall clock, random, or the live broker.
 */

const SIDE = { BUY: 'BUY', SELL: 'SELL' };

export const runBacktest = ({
  data,
  strategy,
  startingBalance = STARTING_BALANCE,
  fillModel = DEFAULT_FILL_MODEL,
  feeBps = DEFAULT_FEE_BPS,
  slippageBps = DEFAULT_SLIPPAGE_BPS,
}) => {
  if (!isKnownFillModel(fillModel)) throw new TypeError(`Unknown fill model "${fillModel}"`);

  const { candles, symbol, startIndex } = data;

  // Trades are stamped with the candle's open time, not the wall clock.
  let candleTime = 0;
  const broker = new PaperBroker({ startingBalance, clock: () => candleTime });

  strategy.reset();

  const equity = [];
  const signals = [];
  const rejections = [];
  let warmupSignals = 0;
  let unfilled = 0;
  let costsPaid = 0n;
  let barsInPosition = 0;

  const totalBps = feeBps + slippageBps;

  /** A signal waiting for its fill bar. At most one: the broker can hold a
   *  short, but only a manual order opens one, so a backtest is long-only. */
  let pending = null;

  const record = (index, time, signal, rawPrice, signalledAt) => {
    const price = applyCosts(rawPrice, signal, totalBps);
    const result = broker.executeOrder(signal, price, symbol);

    if (!result.accepted) {
      rejections.push({ index, time, signal, reason: result.reason });
      return;
    }

    costsPaid += costOf(rawPrice, price, result.quantity);
    signals.push({ index, time, signal, rawPrice, price, quantity: result.quantity, signalledAt });
  };

  const startedAt = process.hrtime.bigint();

  for (let i = 0; i < candles.length; i += 1) {
    const candle = candles[i];
    candleTime = Number(candle.open_time);

    // 1. Fill first, at THIS bar's open, before the bar has played out.
    if (pending && pending.fill.index === i) {
      record(i, candleTime, pending.signal, pending.fill.price, pending.signalledAt);
      pending = null;
    }

    // 2. Mark to this bar's close for equity.
    broker.mark(symbol, candle.close);

    // 3. The strategy sees the bar only once it has closed. Warmup candles are
    //    fed too, or its cross trackers would be empty at startIndex and the
    //    first real crossing would be missed.
    const signal = strategy.onCandle(candle, data.indicatorAt(i), {
      hasPosition: broker.hasPosition(symbol),
    });

    if (i < startIndex) {
      if (signal) warmupSignals += 1;
    } else if (signal === SIDE.BUY || signal === SIDE.SELL) {
      const fill = resolveFill(fillModel, candles, i);

      if (!fill) unfilled += 1;                         // no bar left to fill on
      else if (fill.index === i) record(i, candleTime, signal, fill.price, candleTime);
      else pending = { signal, fill, signalledAt: candleTime };
    }

    if (i >= startIndex) {
      if (broker.hasPosition(symbol)) barsInPosition += 1;

      // Sampled every candle so drawdown is measured against the real path, not
      // just the points where a trade happened.
      equity.push({ time: candleTime, equity: Number(broker.getSummary().equity) });
    }
  }

  if (pending) unfilled += 1;

  // Close anything still open at the last price. An unresolved position would
  // leave the final equity dependent on where the range happened to stop.
  // Costs apply here too - liquidating is a real trade.
  if (broker.hasPosition(symbol)) {
    const last = candles.at(-1);
    broker.mark(symbol, applyCosts(last.close, SIDE.SELL, totalBps));
  }

  const forcedExits = broker.closeAllPositions()
    .filter((result) => result.accepted)
    .map((result) => result.trade);

  // The liquidation happens ON the last bar, which already has a sample. Pushing
  // would give the curve two points on one timestamp, which the chart's setData
  // rejects by throwing - blanking the page. Replace that sample instead.
  if (forcedExits.length > 0) {
    const closed = { time: candleTime, equity: Number(broker.getSummary().equity) };

    if (equity.at(-1)?.time === candleTime) equity[equity.length - 1] = closed;
    else equity.push(closed);
  }

  const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
  const summary = broker.getSummary();

  // A backtest that placed no trades looks the same whether the strategy never
  // signalled or the account could never afford a share. Say which.
  const warnings = [];
  const unaffordable = rejections.filter((r) => r.reason === 'INSUFFICIENT_FUNDS').length;

  // Two very different situations, and the old single message described only
  // the first: an account that could never buy anything, and one that traded
  // and then shrank below the price of a unit. Saying "to trade at all" after
  // 95 filled trades is simply wrong.
  if (unaffordable > 0) {
    const price = Number(candles.at(-1).close);
    const traded = broker.getTrades().length;

    warnings.push(traded === 0
      ? `No trade was possible: one ${symbol} costs about ${price.toFixed(2)}, the account ` +
        `started with ${Number(startingBalance).toFixed(2)}, and this broker buys whole units ` +
        `only. Raise startingBalance above the price to trade at all.`
      : `${unaffordable} later signal(s) were skipped: the account had fallen below the price ` +
        `of one whole ${symbol} (about ${price.toFixed(2)}). The ${traded} trade(s) below are ` +
        `real, but the strategy asked for more than the balance could take.`);
  }

  if (broker.getTrades().length === 0 && unaffordable === 0) {
    warnings.push('The strategy never produced an actionable signal over this range.');
  }

  if (unfilled > 0) {
    warnings.push(`${unfilled} signal(s) had no bar left to fill on and were dropped.`);
  }

  for (const warning of warnings) console.warn(`${LOG_BACKTEST} ${warning}`);

  console.log(
    `${LOG_BACKTEST} ${strategy.getName()} over ${candles.length - startIndex} candles ` +
    `[${fillModel}, ${totalBps}bps]: ${broker.getTrades().length} trade(s), ` +
    `equity ${summary.equity}, costs ${formatMoney(costsPaid)} in ${elapsedMs.toFixed(0)}ms`
  );

  return {
    symbol,
    interval: data.interval,
    strategy: strategy.describe(),
    fillModel,
    feeBps,
    slippageBps,
    costsPaid: formatMoney(costsPaid),
    from: data.from,
    to: data.to,
    candlesEvaluated: candles.length - startIndex,
    barsInPosition,
    warmupBars: startIndex,
    warmupSignals,
    unfilled,
    startingBalance: summary.startingBalance,
    summary,
    trades: broker.getTrades(),
    forcedExits: forcedExits.length,
    signals,
    rejections,
    warnings,
    equity,
    elapsedMs,
  };
};
