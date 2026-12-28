import { memo, useState } from 'react';
import { useManualOrder } from '../hooks/useManualOrder.js';
import { PositionsTable } from './PositionsTable.jsx';

const money = (value) =>
  value === null || value === undefined
    ? '-'
    : Number(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Whole units only, and a short reserves the same cash a long does. */
const affordable = (cash, price, costBps) => {
  const c = Number(cash);
  const p = Number(price) * (1 + costBps / 10_000);
  return Number.isFinite(c) && Number.isFinite(p) && p > 0 ? Math.floor(c / p) : 0;
};

const Fact = ({ label, value }) => (
  <div>
    <dt>{label}</dt>
    <dd>{value}</dd>
  </div>
);

/**
 * Hand-placed orders, filled instantly at the last streamed price plus costs.
 *
 * Each press OPENS a new lot - several trades may run at once, long and short
 * together. Closing is per-lot, from the table above, because with more than
 * one open there is no longer a single obvious thing for "sell" to close.
 */
const TradeTicketImpl = ({ account, lastPrice, symbol }) => {
  const { busy, result, submit } = useManualOrder();
  const [quantity, setQuantity] = useState('');

  const cash = account?.balance;
  const lots = account?.positions?.filter((p) => p.symbol === symbol) ?? [];
  const costBps = account?.costBps ?? 0;
  const max = affordable(cash, lastPrice, costBps);

  const units = quantity.trim() === '' ? null : Number(quantity);
  const sized = units === null || (Number.isInteger(units) && units >= 1 && units <= max);
  const canOpen = max >= 1 && sized;

  const reason = max < 1
    ? `${money(cash)} does not cover one whole ${symbol} at ${money(lastPrice)}.`
    : !sized
      ? `Enter a whole number from 1 to ${max}, or leave it blank for all.`
      : lots.length > 0
        ? `Opens another lot alongside the ${lots.length} already open. Close them individually above.`
        : 'Buy opens a long, sell opens a short - both reserve the same cash.';

  return (
    <div className="ticket">
      <h3 className="ticket__heading">Open positions</h3>

      <PositionsTable positions={account?.positions ?? []} compact />

      <h3 className="ticket__heading">Order</h3>

      <dl className="ticket__facts">
        <Fact label="cash" value={money(cash)} />
        <Fact label="last price" value={money(lastPrice)} />
        <Fact label="covers at most" value={max} />
        <Fact label="equity" value={money(account?.equity)} />
        <Fact label="cost per side" value={`${(costBps / 100).toFixed(2)}%`} />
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
          type="button" className="btn btn--buy" disabled={busy || !canOpen}
          onClick={() => submit({ side: 'BUY', quantity: units })}
        >Buy / long</button>
        <button
          type="button" className="btn btn--sell" disabled={busy || !canOpen}
          onClick={() => submit({ side: 'SELL', quantity: units })}
        >Sell / short</button>
      </div>

      {/* A disabled button that does not say why reads as broken, not refused. */}
      <p className="rules__hint">{reason}</p>

      {result && (
        <p className={result.accepted ? 'builder__status' : 'builder__status builder__status--bad'}>
          {result.accepted
            ? `${result.action.replace('_', ' ').toLowerCase()} - ${result.quantity} ${result.symbol} @ ${money(result.price)}`
            : `${result.reason}: ${result.detail}`}
        </p>
      )}
    </div>
  );
};

export const TradeTicket = memo(TradeTicketImpl);
