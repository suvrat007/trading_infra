import { memo } from 'react';
import { useStrategyBuilder } from '../hooks/useStrategyBuilder.js';
import {
  CONST_OPTION, OPERATORS, PRICE_FIELDS, operandOption, paramNames,
} from '../utils/strategy/builder.js';

/**
 * One dropdown, not a type picker plus a value picker.
 *
 * Splitting them put the type into the sentence - "when price open is at or
 * above indicator vwap20" - where it reads as noise. Grouped options say the
 * same thing without spending a word on it.
 */
const Operand = ({ kind, value, indicators, params, onChange, disabled }) => (
  <div className="rule__operand">
    <select
      className="rule__pick" disabled={disabled}
      value={operandOption(kind, value)}
      onChange={(e) => {
        const picked = e.target.value;
        if (picked === CONST_OPTION) return onChange('const', '');

        const separator = picked.indexOf(':');
        if (separator < 0) return onChange('price', '');
        onChange(picked.slice(0, separator), picked.slice(separator + 1));
      }}
    >
      <option value="">choose…</option>
      <optgroup label="the candle">
        {PRICE_FIELDS.map((field) => <option key={field} value={`price:${field}`}>{field}</option>)}
      </optgroup>
      <optgroup label="an indicator">
        {indicators.map((name) => <option key={name} value={`indicator:${name}`}>{name}</option>)}
      </optgroup>
      {params.length > 0 && (
        <optgroup label="a setting">
          {params.map((name) => <option key={name} value={`param:${name}`}>{name}</option>)}
        </optgroup>
      )}
      <option value={CONST_OPTION}>a fixed number…</option>
    </select>

    {kind === 'const' && (
      <input
        className="rule__num" type="number" value={value} placeholder="e.g. 81000"
        onChange={(e) => onChange('const', e.target.value)} disabled={disabled}
      />
    )}
  </div>
);

const Section = ({ side, title, hint, section, errors, indicators, params, builder }) => (
  <div className="rules">
    <div className="rules__head">
      <h3 className="rules__title">{title}</h3>
      <select
        className="rules__combinator"
        value={section.combinator}
        onChange={(e) => builder.setCombinator(side, e.target.value)}
        disabled={builder.busy}
      >
        <option value="all">all must be true</option>
        <option value="any">any may be true</option>
      </select>
    </div>

    <p className="rules__hint">{hint}</p>

    {section.rows.map((row) => {
      const rowErrors = errors[row.rowId] ?? [];

      return (
        <div key={row.rowId} className={`rule${rowErrors.length ? ' rule--bad' : ''}`}>
          {/* Reads top to bottom as one sentence: when <this> <does this> <that>. */}
          <div className="rule__line">
            <span className="rule__word">when</span>

            <Operand
              kind={row.leftKind} value={row.leftValue} indicators={indicators} params={params} disabled={builder.busy}
              onChange={(k, v) => builder.setOperand(side, row.rowId, 'left', k, v)}
            />

            <select
              className="rule__op" value={row.op} disabled={builder.busy}
              onChange={(e) => builder.setRowField(side, row.rowId, 'op', e.target.value)}
            >
              {OPERATORS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>

            <Operand
              kind={row.rightKind} value={row.rightValue} indicators={indicators} params={params} disabled={builder.busy}
              onChange={(k, v) => builder.setOperand(side, row.rowId, 'right', k, v)}
            />

            <button
              type="button" className="iconbtn rule__remove" title="Remove condition"
              onClick={() => builder.removeRow(side, row.rowId)}
              disabled={builder.busy || section.rows.length === 1}
            >×</button>
          </div>

          {rowErrors.map((e, i) => <p key={i} className="rule__error">{e.message}</p>)}
        </div>
      );
    })}

    <button
      type="button" className="btn btn--ghost"
      onClick={() => builder.addRow(side, indicators[0])}
      disabled={builder.busy}
    >+ condition</button>
  </div>
);

/**
 * Builds a rule strategy from the indicators the server says it computes.
 * Nothing here is hardcoded - remove an indicator server-side and it vanishes.
 */
const StrategyBuilderImpl = ({ indicators = [], timeframes = [], timeframe = '1m', onChanged }) => {
  const builder = useStrategyBuilder({ timeframe, onChanged });
  const { draft, status, rowErrors } = builder;
  const params = paramNames(draft.params);

  return (
    <section className="panel panel--builder">
      {/* No title here - the sidebar tab already says "Strategy builder". */}
      {builder.editingId && (
        <span className="badge badge--off badge--lone">editing #{builder.editingId}</span>
      )}

      <div className="builder__meta">
        <label className="field">
          <span className="field__label">name</span>
          <input
            className="field__input" value={draft.name} placeholder="Pullback in an uptrend"
            onChange={(e) => builder.setField('name', e.target.value)} disabled={builder.busy}
          />
        </label>

        <label className="field">
          <span className="field__label">timeframe</span>
          <select
            className="field__input" value={draft.timeframe} disabled={builder.busy}
            onChange={(e) => builder.setField('timeframe', e.target.value)}
          >
            {timeframes.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </label>

        <label className="field">
          <span className="field__label">note</span>
          <input
            className="field__input" value={draft.description} placeholder="what it is for"
            onChange={(e) => builder.setField('description', e.target.value)} disabled={builder.busy}
          />
        </label>
      </div>

      {/* Named numbers the conditions can refer to, so one edit retunes every
          place a threshold is used - and so walk-forward has something to sweep. */}
      <div className="params">
        <h3 className="rules__title">Settings</h3>

        {draft.params.map((param) => (
          <div className="params__row" key={param.paramId}>
            <input
              className="rule__pick" value={param.name} placeholder="name" disabled={builder.busy}
              onChange={(e) => builder.setParamField(param.paramId, 'name', e.target.value)}
            />
            <input
              className="rule__num" type="number" value={param.value} placeholder="0"
              disabled={builder.busy}
              onChange={(e) => builder.setParamField(param.paramId, 'value', e.target.value)}
            />
            <button
              type="button" className="iconbtn" title="Remove setting" disabled={builder.busy}
              onClick={() => builder.removeParam(param.paramId)}
            >&times;</button>
          </div>
        ))}

        <button
          type="button" className="btn btn--ghost" onClick={builder.addParam} disabled={builder.busy}
        >+ setting</button>
      </div>

      <div className="builder__sections">
        <Section
          side="entry" title="Entry" hint="When to open a position"
          section={draft.entry} errors={rowErrors.entry} indicators={indicators} params={params} builder={builder}
        />
        <Section
          side="exit" title="Exit" hint="When to close it"
          section={draft.exit} errors={rowErrors.exit} indicators={indicators} params={params} builder={builder}
        />
      </div>

      {rowErrors.document.map((e, i) => (
        <p key={i} className="panel__error">{e.path ? `${e.path}: ` : ''}{e.message}</p>
      ))}

      <div className="form__actions">
        <button type="button" className="btn btn--primary" onClick={builder.save} disabled={builder.busy || !builder.valid}>
          {builder.editingId ? 'Update' : 'Save'}
        </button>
        <button type="button" className="btn" onClick={builder.reset} disabled={builder.busy}>New</button>
      </div>

      {!builder.complete && (
        <p className="rules__hint">Name it and fill both sides of every condition to save.</p>
      )}

      {status && (
        <p className={`builder__status${status.kind === 'ok' ? '' : ' builder__status--bad'}`}>
          {status.message}
        </p>
      )}

      {builder.saved.length > 0 && (
        <div className="saved">
          <h3 className="rules__title">Saved</h3>
          {builder.saved.map((s) => (
            <div key={s.id} className="saved__row">
              <button type="button" className="saved__name" onClick={() => builder.load(s)} disabled={builder.busy}>
                {s.name}
                <span className="saved__meta">{s.document.timeframe} · {s.indicators.join(' ')}</span>
              </button>
              <button type="button" className="btn btn--sm" onClick={() => builder.start(s.id)} disabled={builder.busy}>Run</button>
              <button type="button" className="iconbtn" title="Delete strategy" onClick={() => builder.remove(s.id)} disabled={builder.busy}>×</button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

export const StrategyBuilder = memo(StrategyBuilderImpl);
