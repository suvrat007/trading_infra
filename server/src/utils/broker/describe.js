import { SIDE } from '../../constants/broker.js';
import { formatMoney } from './money.js';

/** Scaled-integer internals -> the string shapes the API and UI consume. */

export const describePosition = (position, mark) => {
  const quantity = BigInt(position.quantity);
  const price = mark ?? position.entryPrice;

  // Both sides reserve entry x quantity in cash. A long is worth the mark; a
  // short is worth its collateral plus whatever the price fell by, which is
  // (2 x entry - mark). Subtracting the basis then gives the right PnL sign
  // for either without a second formula.
  const costBasis = position.entryPrice * quantity;
  const marketValue = position.side === SIDE.SELL
    ? (position.entryPrice * 2n - price) * quantity
    : price * quantity;

  return {
    id: position.id,
    symbol: position.symbol,
    side: position.side,
    quantity: position.quantity,
    entryPrice: formatMoney(position.entryPrice),
    markPrice: formatMoney(price),
    costBasis: formatMoney(costBasis),
    marketValue: formatMoney(marketValue),
    unrealizedPnl: formatMoney(marketValue - costBasis),
    openedAt: position.openedAt,
  };
};

export const describeTrade = (trade) => ({
  id: trade.id,
  lotId: trade.lotId ?? null, // which open lot this closed; null for old rows
  symbol: trade.symbol,
  side: trade.side,
  quantity: trade.quantity,
  entryPrice: formatMoney(trade.entryPrice),
  exitPrice: formatMoney(trade.exitPrice),
  pnl: formatMoney(trade.pnl),
  openedAt: trade.openedAt,
  closedAt: trade.closedAt,
});
