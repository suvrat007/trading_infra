import { memo, useState } from 'react';
import { useWalkForward } from '../hooks/useBacktest.js';
import { parseValues, suggestValues } from '../utils/strategy/grid.js';
import { Field } from './Field.jsx';
import { Stat } from './Stat.jsx';

const OBJECTIVES = [
  { id: 'sharpe', label: 'Sharpe' },
  { id: 'return', label: 'Return' },
  { id: 'profitFactor', label: 'Profit factor' },
];

const pct = (value) => `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
const tone = (value) => (value >= 0 ? 'up' : 'down');
const day = (ms) => new Date(ms).toISOString().slice(0, 10);
const chosenText = (params) =>
  Object.entries(params).map(([key, value]) => `${key} ${value}`).join(', ') || '-';

const Results = ({ result }) => {
  const { summary, folds } = result;

  return (
    <div className="bt__results">
      <div className="stats">
        <Stat label="in-sample avg" value={pct(summary.inSampleReturnPercent)} tone={tone(summary.inSampleReturnPercent)} />
        <Stat label="out-of-sample avg" value={pct(summary.outOfSampleReturnPercent)} tone={tone(summary.outOfSampleReturnPercent)} />
        <Stat label="efficiency" value={summary.efficiency === null ? 'n/a' : summary.efficiency.toFixed(2)} />
        <Stat label="profitable tests" value={`${summary.outOfSampleWinRate.toFixed(0)}%`} />
        <Stat label="folds x combos" value={`${summary.foldCount} x ${result.candidates}`} />
      </div>

      <div className="tablewrap tablewrap--folds">
        <table className="table">
          <thead>
            <tr><th>Test period</th><th>Chosen</th><th>In-sample</th><th>Out-of-sample</th><th>Trades</th><th>Max DD</th></tr>
          </thead>
          <tbody>
            {folds.map((fold) => (
              <tr key={fold.testFrom}>
                <td>{day(fold.testFrom)} to {day(fold.testTo)}</td>
                <td>{chosenText(fold.chosen)}</td>
                <td className={`num num--${tone(fold.inSample.returnPercent)}`}>{pct(fold.inSample.returnPercent)}</td>
                <td className={`num num--${tone(fold.outOfSample.returnPercent)}`}>{pct(fold.outOfSample.returnPercent)}</td>
                <td className="num">{fold.outOfSample.trades}</td>
                <td className="num">-{fold.outOfSample.maxDrawdownPercent.toFixed(2)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/**
 * Tunes a strategy on one window and scores it on the next, unseen one.
 * Good in-sample and poor out-of-sample means the settings were curve-fitted.
 */
const WalkForwardPanelImpl = ({ strategies, timeframes, startingBalance }) => {
  const { result, error, running, run, clear } = useWalkForward();

  const [strategyId, setStrategyId] = useState('');
  const [interval, setInterval] = useState('');
  const [trainBars, setTrainBars] = useState('1000');
  const [testBars, setTestBars] = useState('250');
  const [objective, setObjective] = useState('sharpe');
  const [values, setValues] = useState({}); // param name -> raw text

  const selected = strategies.find((s) => String(s.id) === strategyId);
  const params = Object.entries(selected?.document.params ?? {});

  const choose = (id) => {
    const next = strategies.find((s) => String(s.id) === id);
    setStrategyId(id);
    setValues(Object.fromEntries(
      Object.entries(next?.document.params ?? {}).map(([key, value]) => [key, suggestValues(value)])
    ));
    clear();
  };

  const grid = Object.fromEntries(params.map(([key]) => [key, parseValues(values[key] ?? '')]));
  const invalid = Object.keys(grid).filter((key) => grid[key] === null);

  const submit = (event) => {
    event.preventDefault();
    if (!selected || invalid.length > 0) return;

    run({
      strategyId: Number(strategyId),
      interval: interval || undefined,
      startingBalance: startingBalance ? Number(startingBalance).toFixed(2) : undefined,
      trainBars: Number(trainBars),
      testBars: Number(testBars),
      objective,
      grid,
    });
  };

  return (
    <section className="panel panel--backtest">
      <div className="panel__head">
        <h2 className="panel__title">Walk-forward</h2>
        {running && <span className="badge badge--on">running…</span>}
      </div>
      <p className="panel__hint">
        Picks the best settings on each training window, then tests them on the bars that follow.
        Trust the out-of-sample column. Default fees and slippage apply.
      </p>

      <form className="bt__form" onSubmit={submit}>
        <Field label="strategy" wide>
          <select className="field__input" value={strategyId} disabled={running}
            onChange={(e) => choose(e.target.value)}>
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

        <Field label="train bars">
          <input className="field__input" type="number" min="20" value={trainBars} disabled={running}
            onChange={(e) => setTrainBars(e.target.value)} />
        </Field>

        <Field label="test bars">
          <input className="field__input" type="number" min="20" value={testBars} disabled={running}
            onChange={(e) => setTestBars(e.target.value)} />
        </Field>

        <Field label="optimise for">
          <select className="field__input" value={objective} disabled={running}
            onChange={(e) => setObjective(e.target.value)}>
            {OBJECTIVES.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </Field>

        <button type="submit" className="btn btn--primary bt__run"
          disabled={running || !selected || invalid.length > 0}>
          {running ? 'Running…' : 'Run walk-forward'}
        </button>

        {params.map(([key]) => (
          <Field key={key} label={`${key} values to try`}>
            <input className="field__input" value={values[key] ?? ''} disabled={running}
              onChange={(e) => setValues((current) => ({ ...current, [key]: e.target.value }))} />
          </Field>
        ))}
      </form>

      {selected && params.length === 0 && (
        <p className="panel__hint">
          This strategy has no params to tune, so each fold just checks how it held up over time.
        </p>
      )}
      {invalid.length > 0 && (
        <p className="panel__error">Enter numbers separated by commas for: {invalid.join(', ')}</p>
      )}
      {error && <p className="panel__error">{error}</p>}
      {result && <Results result={result} />}
    </section>
  );
};

export const WalkForwardPanel = memo(WalkForwardPanelImpl);
