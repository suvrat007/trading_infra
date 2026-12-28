import { memo, useState } from 'react';
import { useBacktest } from '../hooks/useBacktest.js';
import { BacktestChart } from './BacktestChart.jsx';
import { BacktestTradeChart } from './BacktestTradeChart.jsx';
import { Field } from './Field.jsx';
import { Stat } from './Stat.jsx';

const pct = (value) => `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
const money = (value) => Number(value).toLocaleString(undefined, {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
});
const days = (ms) => (ms / 86_400_000 >= 1 ? `${(ms / 86_400_000).toFixed(1)}d` : `${(ms / 3_600_000).toFixed(1)}h`);

const Results = ({ result }) => {
  const m = result.metrics;
  const beat = result.benchmark ? m.totalReturnPercent - result.benchmark.totalReturnPercent : null;

  return (
    <div className="bt__results">
      <div className="stats">
        <Stat label="net profit" value={money(m.netProfit)} tone={Number(m.netProfit) >= 0 ? 'up' : 'down'} />
        <Stat label="return" value={pct(m.totalReturnPercent)} tone={m.totalReturnPercent >= 0 ? 'up' : 'down'} />
        <Stat label="max drawdown" value={`-${m.maxDrawdown.percent.toFixed(2)}%`} tone="down" />
        <Stat label="sharpe" value={m.sharpe.toFixed(2)} />
        <Stat label="profit factor" value={Number.isFinite(m.profitFactor) ? m.profitFactor.toFixed(2) : '∞'} />
        <Stat label="trades" value={`${m.tradeCount}`} />
        <Stat label="win rate" value={`${m.winRatePercent.toFixed(0)}%`} />
        <Stat label="exposure" value={`${m.exposurePercent.toFixed(0)}%`} />
        <Stat label="avg hold" value={days(m.averageHoldMs)} />
        <Stat label="costs paid" value={money(m.costsPaid)} tone="down" />
      </div>

      {result.warnings?.map((warning, i) => <p key={i} className="panel__error">{warning}</p>)}

      <div className="bt__split">
        <div className="bt__chartbox">
          <div className="bt__chartbar">
            <span className="bt__legend"><i className="dot dot--price" /> price</span>
            <span className="bt__legend">&#9650; entry</span>
            <span className="bt__legend">&#9660; exit, coloured by result</span>
            <span className="bt__verdict">{result.trades.length} trades</span>
          </div>
          <BacktestTradeChart candles={result.candles} trades={result.trades} />
        </div>

        <div className="bt__side">
          <div className="bt__chartbar">
            <span className="bt__legend"><i className="dot dot--equity" /> strategy</span>
            <span className="bt__legend"><i className="dot dot--bench" /> buy &amp; hold {result.benchmark ? pct(result.benchmark.totalReturnPercent) : ''}</span>
            {beat !== null && (
              <span className={`bt__verdict${beat >= 0 ? ' bt__verdict--up' : ' bt__verdict--down'}`}>
                {pct(beat)}
              </span>
            )}
          </div>
          <BacktestChart equity={result.equity} benchmark={result.benchmarkEquity} />
        </div>
      </div>
    </div>
  );
};

/**
 * Runs a saved strategy over stored history.
 * Strategies and timeframes come from the server; nothing here is hardcoded.
 */
const BacktestPanelImpl = ({ strategies = [], timeframes = [], startingBalance }) => {
  const { result, error, running, run } = useBacktest();

  const [strategyId, setStrategyId] = useState('');
  const [interval, setInterval] = useState('');

  // Defaults to the live account's starting cash, which arrives after mount.
  // Hardcoding 100,000 while the account held 1,000,000 silently changed the
  // result: whole-unit sizing meant the smaller balance ran out mid-run.
  const [typedBalance, setTypedBalance] = useState(null);
  const balance = typedBalance ?? (startingBalance ? String(Math.round(Number(startingBalance))) : '100000');
  const [feeBps, setFeeBps] = useState('10');
  const [slippageBps, setSlippageBps] = useState('5');

  const selected = strategies.find((s) => String(s.id) === strategyId);

  const submit = (event) => {
    event.preventDefault();
    if (!selected) return;

    run({
      strategyId: Number(strategyId),
      interval: interval || undefined,   // blank = whatever the strategy declares
      startingBalance: Number(balance).toFixed(2),
      feeBps: Number(feeBps),
      slippageBps: Number(slippageBps),
    });
  };

  if (strategies.length === 0) {
    return (
      <section className="panel panel--backtest">
        <h2 className="panel__title">Backtest</h2>
        <p className="panel__empty">Save a strategy first, then backtest it here.</p>
      </section>
    );
  }

  return (
    <section className="panel panel--backtest">
      <div className="panel__head">
        <h2 className="panel__title">Backtest</h2>
        {running && <span className="badge badge--on">running…</span>}
      </div>

      <form className="bt__form" onSubmit={submit}>
        <Field label="strategy" wide>
          <select className="field__input" value={strategyId} disabled={running}
            onChange={(e) => setStrategyId(e.target.value)}>
            <option value="">choose…</option>
            {strategies.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>

        <Field label="timeframe">
          <select className="field__input" value={interval} disabled={running}
            onChange={(e) => setInterval(e.target.value)}>
            <option value="">{selected ? selected.document.timeframe : 'default'}</option>
            {timeframes.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </Field>

        <Field label="balance">
          <input className="field__input" type="number" value={balance} disabled={running}
            onChange={(e) => setTypedBalance(e.target.value)} />
        </Field>

        <Field label="fee bps">
          <input className="field__input" type="number" value={feeBps} disabled={running}
            onChange={(e) => setFeeBps(e.target.value)} />
        </Field>

        <Field label="slippage bps">
          <input className="field__input" type="number" value={slippageBps} disabled={running}
            onChange={(e) => setSlippageBps(e.target.value)} />
        </Field>

        <button type="submit" className="btn btn--primary bt__run" disabled={running || !selected}>
          {running ? 'Running…' : 'Run backtest'}
        </button>
      </form>

      {error && <p className="panel__error">{error}</p>}
      {result && <Results result={result} />}
    </section>
  );
};

export const BacktestPanel = memo(BacktestPanelImpl);
