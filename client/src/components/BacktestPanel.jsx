import { memo, useState } from 'react';
import { useBacktest } from '../hooks/useBacktest.js';
import { BacktestChart } from './BacktestChart.jsx';

const pct = (value) => `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
const money = (value) => Number(value).toLocaleString(undefined, {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
});
const days = (ms) => (ms / 86_400_000 >= 1 ? `${(ms / 86_400_000).toFixed(1)}d` : `${(ms / 3_600_000).toFixed(1)}h`);

const Stat = ({ label, value, tone }) => (
  <div className="stat">
    <span className="stat__label">{label}</span>
    <span className={`stat__value${tone ? ` stat__value--${tone}` : ''}`}>{value}</span>
  </div>
);

const Results = ({ result }) => {
  const m = result.metrics;
  const beat = result.benchmark ? m.totalReturnPercent - result.benchmark.totalReturnPercent : null;

  return (
    <>
      <div className="stats">
        <Stat label="net profit" value={money(m.netProfit)} tone={Number(m.netProfit) >= 0 ? 'up' : 'down'} />
        <Stat label="return" value={pct(m.totalReturnPercent)} tone={m.totalReturnPercent >= 0 ? 'up' : 'down'} />
        <Stat label="max drawdown" value={`-${m.maxDrawdown.percent.toFixed(2)}%`} tone="down" />
        <Stat label="sharpe" value={m.sharpe.toFixed(2)} />
        <Stat label="trades" value={`${m.tradeCount}`} />
        <Stat label="win rate" value={`${m.winRatePercent.toFixed(0)}%`} />
        <Stat label="profit factor" value={Number.isFinite(m.profitFactor) ? m.profitFactor.toFixed(2) : '∞'} />
        <Stat label="exposure" value={`${m.exposurePercent.toFixed(0)}%`} />
        <Stat label="avg hold" value={days(m.averageHoldMs)} />
        <Stat label="costs paid" value={money(m.costsPaid)} tone="down" />
      </div>

      <BacktestChart equity={result.equity} benchmark={result.benchmarkEquity} />

      {result.benchmark && (
        <p className="panel__note">
          buy &amp; hold {pct(result.benchmark.totalReturnPercent)}
          {beat !== null && <> · strategy <strong>{pct(beat)}</strong> vs doing nothing</>}
        </p>
      )}

      {result.warnings?.map((warning, i) => <p key={i} className="panel__error">{warning}</p>)}

      {result.trades.length > 0 && (
        <div className="blotter">
          <table className="blotter__table">
            <thead>
              <tr><th>opened</th><th>closed</th><th>entry</th><th>exit</th><th>pnl</th></tr>
            </thead>
            <tbody>
              {result.trades.map((t) => (
                <tr key={t.id}>
                  <td>{new Date(Number(t.openedAt)).toISOString().slice(0, 10)}</td>
                  <td>{new Date(Number(t.closedAt)).toISOString().slice(0, 10)}</td>
                  <td>{Number(t.entryPrice).toFixed(2)}</td>
                  <td>{Number(t.exitPrice).toFixed(2)}</td>
                  <td className={Number(t.pnl) >= 0 ? 'up' : 'down'}>{money(t.pnl)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
};

/**
 * Runs a saved strategy over stored history.
 * Strategies and timeframes come from the server; nothing here is hardcoded.
 */
const BacktestPanelImpl = ({ strategies = [], timeframes = [] }) => {
  const { result, error, running, run } = useBacktest();

  const [strategyId, setStrategyId] = useState('');
  const [interval, setInterval] = useState('');
  const [balance, setBalance] = useState('100000');
  const [feeBps, setFeeBps] = useState('10');
  const [slippageBps, setSlippageBps] = useState('5');

  const selected = strategies.find((s) => String(s.id) === strategyId);

  const submit = (event) => {
    event.preventDefault();
    if (!selected) return;

    run({
      strategyId: Number(strategyId),
      // Blank means "whatever the strategy declares".
      interval: interval || undefined,
      startingBalance: Number(balance).toFixed(2),
      feeBps: Number(feeBps),
      slippageBps: Number(slippageBps),
    });
  };

  return (
    <section className="panel panel--backtest">
      <div className="panel__head">
        <h2 className="panel__title">Backtest</h2>
        {running && <span className="badge badge--on">running…</span>}
      </div>

      {strategies.length === 0 ? (
        <p className="panel__empty">Save a strategy first, then backtest it here.</p>
      ) : (
        <form className="form" onSubmit={submit}>
          <label className="field">
            <span className="field__label">strategy</span>
            <select className="field__input" value={strategyId} disabled={running}
              onChange={(e) => setStrategyId(e.target.value)}>
              <option value="">choose…</option>
              {strategies.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>

          <div className="backtest__row">
            <label className="field">
              <span className="field__label">timeframe</span>
              <select className="field__input" value={interval} disabled={running}
                onChange={(e) => setInterval(e.target.value)}>
                <option value="">{selected ? selected.document.timeframe : 'default'}</option>
                {timeframes.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </label>

            <label className="field">
              <span className="field__label">balance</span>
              <input className="field__input" type="number" value={balance} disabled={running}
                onChange={(e) => setBalance(e.target.value)} />
            </label>
          </div>

          <div className="backtest__row">
            <label className="field">
              <span className="field__label">fee bps</span>
              <input className="field__input" type="number" value={feeBps} disabled={running}
                onChange={(e) => setFeeBps(e.target.value)} />
            </label>

            <label className="field">
              <span className="field__label">slippage bps</span>
              <input className="field__input" type="number" value={slippageBps} disabled={running}
                onChange={(e) => setSlippageBps(e.target.value)} />
            </label>
          </div>

          <div className="form__actions">
            <button type="submit" className="btn btn--primary" disabled={running || !selected}>
              {running ? 'Running…' : 'Run backtest'}
            </button>
          </div>
        </form>
      )}

      {error && <p className="panel__error">{error}</p>}
      {result && <Results result={result} />}
    </section>
  );
};

export const BacktestPanel = memo(BacktestPanelImpl);
