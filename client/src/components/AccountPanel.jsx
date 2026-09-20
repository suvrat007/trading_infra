const money = (value) => (value === undefined || value === null ? '-' : Number(value).toFixed(2));

const signClass = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n === 0) return '';
  return n > 0 ? ' num--up' : ' num--down';
};

/** Cash, equity and PnL. Open positions live on the Screener's trading panel. */
export const AccountPanel = ({ account }) => {
  if (!account) {
    return <section className="panel"><h2 className="panel__title">Account</h2><p className="panel__empty">Loading…</p></section>;
  }

  return (
    <section className="panel">
      <h2 className="panel__title">Account</h2>

      <dl className="stats">
        <div className="stat"><dt>Cash</dt><dd>{money(account.balance)}</dd></div>
        <div className="stat"><dt>Equity</dt><dd>{money(account.equity)}</dd></div>
        <div className="stat">
          <dt>Realized</dt>
          <dd className={signClass(account.realizedPnl)}>{money(account.realizedPnl)}</dd>
        </div>
        <div className="stat">
          <dt>Unrealized</dt>
          <dd className={signClass(account.unrealizedPnl)}>{money(account.unrealizedPnl)}</dd>
        </div>
      </dl>
    </section>
  );
};
