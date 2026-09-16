import { formatMoney, parseMoney } from '../utils/broker/money.js';

/**
 * Fees and slippage, folded into the fill price.
 *
 * Charging a fee on notional and inflating the price by the same rate are
 * arithmetically identical — price*(1+r)*qty == price*qty + price*qty*r — so
 * this needs no change to PaperBroker. It is also slightly more honest: with an
 * inflated price you can afford marginally fewer units, which is what actually
 * happens when fees come out of the same cash.
 *
 * Exact throughout: scaled BigInt, never a float.
 */

const BPS = 10_000n;

/** Rounding always goes AGAINST the trader, so costs are never understated. */
const ceilDiv = (value, divisor) => (value + divisor - 1n) / divisor;

export const SIDE = Object.freeze({ BUY: 'BUY', SELL: 'SELL' });

/**
 * @param {string} price   the raw fill price
 * @param {'BUY'|'SELL'} side
 * @param {number} totalBps  fee + slippage, in basis points
 * @returns {string} the effective price, as a decimal string
 */
export const applyCosts = (price, side, totalBps) => {
  const scaled = parseMoney(price);
  if (!Number.isFinite(totalBps) || totalBps <= 0) return formatMoney(scaled);

  const bps = BigInt(Math.round(totalBps));

  // A buyer pays more, a seller receives less.
  const adjusted = side === SIDE.BUY
    ? ceilDiv(scaled * (BPS + bps), BPS)
    : (scaled * (BPS - bps)) / BPS;

  return formatMoney(adjusted);
};

/** What the adjustment cost, for reporting. */
export const costOf = (rawPrice, effectivePrice, quantity) => {
  const difference = parseMoney(rawPrice) - parseMoney(effectivePrice);
  const magnitude = difference < 0n ? -difference : difference;
  return magnitude * BigInt(quantity);
};
