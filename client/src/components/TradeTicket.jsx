import { memo, useState } from 'react';
import { useManualOrder } from '../hooks/useManualOrder.js';

const money = (value) =>
  value === null || value === undefined
    ? '—'
    : Number(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const signed = (value) => `${Number(value) >= 0 ? '+' : ''}${money(value)}`;

/** Whole units only, and a short reserves the same cash a long does. */
const affordable = (cash, price) => {
  const c = Number(cash);
  const p = Number(price);
  return Number.isFinite(c) && Number.isFinite(p) && p > 0 ? Math.floor(c / p) : 0;
};

const Fact = ({ label, value, tone }) => (
  <div>
    <dt>{label}</dt>
    <dd className={tone ? `ticket__${tone}` : undefined}>{value}</dd>
  </div>
);

/**
 * Hand-placed orders, filled instantly at the last streamed price.
 *
 * BUY and SELL are actions, not directions — the server decides what each one
 * means from what is already held. Flat, they open a long or a short; holding,
 * the matching side adds and the opposite side closes. The labels below say
 * which of those you are about to do.
 */
const TradeTicketImpl = ({ account, lastPrice, symbol }) => {
  const { busy, result, submit } = useManualOrder();
  const [quantity, setQuantity] = useState('');

  const cash = account?.balance;
  const position = account?.positions?.find((p) => p.symbol === symbol) ?? null;
  const short = position?.side === 'SELL';
  const max = affordable(cash, lastPrice);

  const units = quantity.trim() === '' ? null : Number(quantity);
  const sized = units === null || (Number.isInteger(units) && units >= 1 && units <= max);

  // Closing needs no collateral, so it is allowed even with nothing spare.
  const canOpen = max >= 1 && sized;
  const canBuy = position ? (short ? true : canOpen) : canOpen;
  const canSell = position ? (short ? canOpen : true) : canOpen;

  const buyLabel = !position ? 'Buy / long' : short ? 'Cover all' : 'Buy more';
  const sellLabel = !position ? 'Sell / short' : short ? 'Short more' : 'Sell all';

  const reason = max < 1 && !position
    ? `${money(cash)} does not cover one whole ${symbol} at ${money(lastPrice)}.`
    : !sized
      ? `Enter a whole number from 1 to ${max}, or leave it blank for all.`
      : position
        ? short
          ? `Cover buys back all ${position.quantity}. Short more averages the entry.`
          : `Buy more averages the entry. Sell closes all ${position.quantity}.`
        : 'Buy opens a long. Sell opens a short — both reserve the same cash.';

  return (
    <div className="ticket">
      <h3 className="ticket__heading">Position</h3>

      {position ? (
        <>
          <span className={`holdings__side holdings__side--${short ? 'short' : 'long'}`}>
            {short ? 'SHORT' : 'LONG'}
          </span>

          <dl className="ticket__facts">
            <Fact label="holding" value={`${position.quantity} ${symbol}`} />
            <Fact label="avg entry" value={money(position.entryPrice)} />
            <Fact label="mark" value={money(position.markPrice)} />
            <Fact label="value" value={money(position.marketValue)} />
            <Fact
              label="unrealised"
              value={signed(position.unrealizedPnl)}
              tone={Number(position.unrealizedPnl) >= 0 ? 'up' : 'down'}
            />
            <Fact label="collateral" value={money(position.costBasis)} />
          </dl>
        </>
      ) : (
        <p className="ticket__flat">Flat — nothing held in {symbol}.</p>
      )}

      <h3 className="ticket__heading">Order</h3>

      <dl className="ticket__facts">
        <Fact label="cash" value={money(cash)} />
        <Fact label="last price" value={money(lastPrice)} />
        <Fact label="covers at most" value={max} />
        <Fact label="equity" value={money(account?.equity)} />
      </dl>

      <label className="ticket__field">
        <span className="ticket__label">units</span>
        <input
          className="rule__num" type="number" min="1" step="1" value={quantity}
          placeholder={`all (${max})`} disabled={busy}
          onChange={(e) => setQuantity(e.target.value)}
        />
      </label>

      <div className="form__actions">
        <button
          type="button" className="btn btn--buy" disabled={busy || !canBuy}
          onClick={() => submit({ side: 'BUY', quantity: units })}
        >{buyLabel}</button>
        <button
          type="button" className="btn btn--sell" disabled={busy || !canSell}
          onClick={() => submit({ side: 'SELL', quantity: units })}
        >{sellLabel}</button>
      </div>

      {/* A disabled button that does not say why reads as broken, not refused. */}
      <p className="rules__hint">{reason}</p>

      {result && (
        <p className={result.accepted ? 'builder__status' : 'builder__status builder__status--bad'}>
          {result.accepted
            ? `${result.action.replace('_', ' ').toLowerCase()} — ${result.quantity} ${result.symbol} @ ${money(result.price)}`
            : `${result.reason}: ${result.detail}`}
        </p>
      )}
    </div>
  );
};

export const TradeTicket = memo(TradeTicketImpl);
