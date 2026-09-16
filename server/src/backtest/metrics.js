import { formatMoney, parseMoney } from '../utils/broker/money.js';
import { getTimeframe } from '../constants/timeframes.js';

/**
 * Turns a backtest result into the numbers you would judge a strategy by.
 *
 * Money stays exact (scaled BigInt). Ratios are floats — a Sharpe of
 * 1.2843719 has no more meaning than 1.28, and the inputs are already estimates.
 */

const MS_PER_YEAR = 365 * 24 * 60 * 60 * 1000;

/** Crypto trades 24/7, so a year is 365 days — not the 252 of an equity market. */
const periodsPerYear = (interval) => {
  const timeframe = getTimeframe(interval);
  return timeframe ? MS_PER_YEAR / timeframe.ms : 365;
};

const mean = (values) => (values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length);

const stdev = (values, average = mean(values)) => {
  if (values.length < 2) return 0;
  const variance = values.reduce((sum, v) => sum + (v - average) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
};

/** Standard deviation of the NEGATIVE returns only — what Sortino uses. */
const downsideDeviation = (returns) => {
  const losses = returns.filter((r) => r < 0);
  if (losses.length < 2) return 0;
  return Math.sqrt(losses.reduce((sum, r) => sum + r ** 2, 0) / losses.length);
};

/** Bar-to-bar returns from the equity curve. */
const returnsOf = (equity) => {
  const returns = [];
  for (let i = 1; i < equity.length; i += 1) {
    const previous = equity[i - 1].equity;
    if (previous > 0) returns.push(equity[i].equity / previous - 1);
  }
  return returns;
};

/**
 * Largest peak-to-trough fall, and when it happened.
 *
 * Measured across the whole equity curve rather than trade to trade: a position
 * that dipped 30% and recovered before its exit shows nothing in the trade list
 * but is exactly the drawdown that would have made you close it.
 */
const maxDrawdown = (equity) => {
  let peak = equity[0]?.equity ?? 0;
  let peakTime = equity[0]?.time ?? null;

  let worst = 0;
  let from = null;
  let to = null;
  let peakValue = peak;
  let troughValue = peak;

  for (const point of equity) {
    if (point.equity > peak) {
      peak = point.equity;
      peakTime = point.time;
    }

    const fall = peak > 0 ? (peak - point.equity) / peak : 0;

    if (fall > worst) {
      worst = fall;
      from = peakTime;
      to = point.time;
      // The peak AT THE TIME of this drawdown, not the curve's all-time high —
      // those differ whenever equity later exceeds the pre-drawdown peak, and
      // reporting the wrong one makes the percentage irreconcilable.
      peakValue = peak;
      troughValue = point.equity;
    }
  }

  return {
    fraction: worst,
    percent: worst * 100,
    peak: from === null ? null : peakValue,
    trough: from === null ? null : troughValue,
    from,
    to,
  };
};

export const summarise = (result) => {
  const { trades, equity, interval, candlesEvaluated, barsInPosition } = result;

  const starting = parseMoney(result.startingBalance);
  const ending = parseMoney(result.summary.equity);
  const net = ending - starting;

  // --- trade statistics, exact ---------------------------------------------
  const pnls = trades.map((t) => parseMoney(t.pnl));
  const wins = pnls.filter((p) => p > 0n);
  const losses = pnls.filter((p) => p < 0n);

  const grossProfit = wins.reduce((a, b) => a + b, 0n);
  const grossLoss = losses.reduce((a, b) => a + b, 0n); // negative

  const averageOf = (list) => (list.length === 0 ? 0n : list.reduce((a, b) => a + b, 0n) / BigInt(list.length));

  const holdMs = trades.map((t) => Number(t.closedAt) - Number(t.openedAt));

  // --- curve statistics, floats --------------------------------------------
  const returns = returnsOf(equity);
  const periods = periodsPerYear(interval);
  const averageReturn = mean(returns);
  const volatility = stdev(returns, averageReturn);
  const downside = downsideDeviation(returns);

  const elapsedMs = equity.length > 1 ? equity.at(-1).time - equity[0].time : 0;
  const years = elapsedMs / MS_PER_YEAR;

  const totalReturn = starting > 0n ? Number(net) / Number(starting) : 0;

  return {
    // headline
    startingBalance: formatMoney(starting),
    endingEquity: formatMoney(ending),
    netProfit: formatMoney(net),
    totalReturnPercent: totalReturn * 100,

    /** Annualised. Meaningless below a few months — reported, not to be trusted. */
    cagrPercent: years > 0 && starting > 0n
      ? ((Number(ending) / Number(starting)) ** (1 / years) - 1) * 100
      : 0,

    // risk
    maxDrawdown: maxDrawdown(equity),

    /**
     * Return per unit of volatility, annualised. Risk-free rate assumed zero.
     * Flat stretches out of the market count as zero-return periods, which
     * drags it down — standard, and worth knowing when comparing to a
     * buy-and-hold figure.
     */
    sharpe: volatility > 0 ? (averageReturn / volatility) * Math.sqrt(periods) : 0,

    /** Sharpe that only penalises downside volatility. */
    sortino: downside > 0 ? (averageReturn / downside) * Math.sqrt(periods) : 0,

    volatilityPercent: volatility * Math.sqrt(periods) * 100,

    // trades
    tradeCount: trades.length,
    winCount: wins.length,
    lossCount: losses.length,
    winRatePercent: trades.length > 0 ? (wins.length / trades.length) * 100 : 0,

    grossProfit: formatMoney(grossProfit),
    grossLoss: formatMoney(grossLoss),

    /** Gross profit / gross loss. Infinity when nothing lost — a red flag, not a win. */
    profitFactor: grossLoss === 0n
      ? (grossProfit > 0n ? Infinity : 0)
      : Number(grossProfit) / Math.abs(Number(grossLoss)),

    averageWin: formatMoney(averageOf(wins)),
    averageLoss: formatMoney(averageOf(losses)),
    largestWin: formatMoney(wins.length ? wins.reduce((a, b) => (b > a ? b : a)) : 0n),
    largestLoss: formatMoney(losses.length ? losses.reduce((a, b) => (b < a ? b : a)) : 0n),

    averageHoldMs: Math.round(mean(holdMs)),

    // how much of the time capital was actually at risk
    exposurePercent: candlesEvaluated > 0 ? (barsInPosition / candlesEvaluated) * 100 : 0,

    costsPaid: result.costsPaid,
    feeBps: result.feeBps,
    slippageBps: result.slippageBps,
    fillModel: result.fillModel,
  };
};

/**
 * Buy on the first bar, hold to the last. The benchmark every strategy has to
 * beat — a strategy that underperforms it did worse than doing nothing.
 */
export const buyAndHold = (result, candles, startIndex) => {
  const first = candles[startIndex];
  const last = candles.at(-1);
  if (!first || !last) return null;

  const entry = parseMoney(first.open);
  const exit = parseMoney(last.close);
  const starting = parseMoney(result.startingBalance);

  if (entry <= 0n) return null;

  const units = Number(starting / entry);
  if (units < 1) return { units: 0, netProfit: formatMoney(0n), totalReturnPercent: 0 };

  const net = (exit - entry) * BigInt(units);

  return {
    units,
    entryPrice: formatMoney(entry),
    exitPrice: formatMoney(exit),
    netProfit: formatMoney(net),
    totalReturnPercent: starting > 0n ? (Number(net) / Number(starting)) * 100 : 0,
  };
};
