import { memo } from 'react';

const money = (value) =>
  Number(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const signed = (value) => `${Number(value) >= 0 ? '+' : ''}${money(value)}`;

/**
 * What is held right now, always on screen above the chart.
 *
 * The ticket shows the same numbers, but it sits behind a sidebar tab — and a
 * position you cannot see while watching the price is the one that hurts.
 */
const HoldingsBarImpl = ({ account, symbol }) => {
  const position = account?.positions?.find((p) => p.symbol === symbol) ?? null;
  const short = position?.side === 'SELL';

  if (!position) {
    return (
      <div className="holdings holdings--flat">
        <span className="holdings__label">flat</span>
        <span className="holdings__item">cash {account ? money(account.balance) : '—'}</span>
      </div>
    );
  }

  const pnl = Number(position.unrealizedPnl);

  return (
    <div className="holdings">
      <span className={`holdings__side holdings__side--${short ? 'short' : 'long'}`}>
        {short ? 'SHORT' : 'LONG'}
      </span>
      <span className="holdings__size">{position.quantity} {symbol}</span>
      <span className="holdings__item">entry {money(position.entryPrice)}</span>
      <span className="holdings__item">mark {money(position.markPrice)}</span>
      <span className="holdings__item">value {money(position.marketValue)}</span>
      <span className={`holdings__pnl holdings__pnl--${pnl >= 0 ? 'up' : 'down'}`}>
        {signed(position.unrealizedPnl)}
      </span>
      <span className="holdings__item holdings__item--right">cash {money(account.balance)}</span>
    </div>
  );
};

export const HoldingsBar = memo(HoldingsBarImpl);
