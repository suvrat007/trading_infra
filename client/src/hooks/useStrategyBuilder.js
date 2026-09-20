import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createStrategy,
  deleteStrategy,
  listStrategies,
  startStrategy,
  updateStrategy,
  validateStrategy,
} from '../utils/api/strategies.js';
import {
  documentToDraft,
  draftToDocument,
  emptyDraft,
  emptyParam,
  emptyRow,
  errorsByRow,
  isDraftComplete,
  isEditable,
} from '../utils/strategy/builder.js';

const VALIDATE_DEBOUNCE_MS = 400;

/** Draft state for the rule builder, plus the saved-strategy list. */
export function useStrategyBuilder({ timeframe = '1m', onChanged } = {}) {
  const [saved, setSaved] = useState([]);
  const [draft, setDraft] = useState(() => emptyDraft(timeframe));
  const [editingId, setEditingId] = useState(null);
  const [errors, setErrors] = useState([]);

  // A form nobody has touched is not wrong, it is blank. Validating on mount
  // greeted every new user with red boxes for fields they had not reached yet.
  const [touched, setTouched] = useState(false);
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);

  const abortRef = useRef(null);

  const refresh = useCallback(async () => {
    try {
      const { strategies } = await listStrategies();
      setSaved(strategies);
    } catch (err) {
      setStatus({ kind: 'error', message: err.message });
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  // Debounced so typing a threshold does not fire a request per keystroke, and
  // aborted so a slow earlier check cannot land after a faster later one.
  useEffect(() => {
    if (!touched) return undefined;

    const timer = setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const result = await validateStrategy(draftToDocument(draft), controller.signal);
        setErrors(result.errors);
      } catch (err) {
        if (err.name !== 'AbortError') setErrors([]);
      }
    }, VALIDATE_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [draft, touched]);

  const update = useCallback((mutate) => {
    setTouched(true);
    setDraft((current) => {
      const next = structuredClone(current);
      mutate(next);
      return next;
    });
  }, []);

  const setField = useCallback((field, value) => update((d) => { d[field] = value; }), [update]);

  const setCombinator = useCallback((side, combinator) =>
    update((d) => { d[side].combinator = combinator; }), [update]);

  const setRowField = useCallback((side, rowId, field, value) =>
    update((d) => {
      const row = d[side].rows.find((r) => r.rowId === rowId);
      if (row) row[field] = value;
    }), [update]);

  // Kind and value move together: picking "vwap20" is one decision, and two
  // sequential updates would briefly leave the row as indicator-with-no-value.
  const setOperand = useCallback((side, rowId, operand, kind, value) =>
    update((d) => {
      const row = d[side].rows.find((r) => r.rowId === rowId);
      if (!row) return;
      row[`${operand}Kind`] = kind;
      row[`${operand}Value`] = value;
    }), [update]);

  const setParamField = useCallback((paramId, field, value) =>
    update((d) => {
      const param = d.params.find((p) => p.paramId === paramId);
      if (param) param[field] = value;
    }), [update]);

  const addParam = useCallback(() => update((d) => { d.params.push(emptyParam()); }), [update]);

  const removeParam = useCallback((paramId) =>
    update((d) => { d.params = d.params.filter((p) => p.paramId !== paramId); }), [update]);

  const addRow = useCallback((side, indicator) =>
    update((d) => { d[side].rows.push(emptyRow(indicator)); }), [update]);

  const removeRow = useCallback((side, rowId) =>
    update((d) => {
      // Never leave a section empty - the validator rejects an empty all/any.
      if (d[side].rows.length > 1) d[side].rows = d[side].rows.filter((r) => r.rowId !== rowId);
    }), [update]);

  const reset = useCallback(() => {
    setDraft(emptyDraft(timeframe));
    setEditingId(null);
    setStatus(null);
    setErrors([]);
    setTouched(false);
  }, [timeframe]);

  const load = useCallback((strategy) => {
    if (!isEditable(strategy.document)) {
      setStatus({ kind: 'error', message: `"${strategy.name}" nests deeper than this editor supports` });
      return;
    }
    setDraft(documentToDraft(strategy.document));
    setEditingId(strategy.id);
    setStatus(null);
    setTouched(true); // a loaded strategy is real content - check it
  }, []);

  const run = useCallback(async (action, successMessage) => {
    setBusy(true);
    setStatus(null);
    try {
      const result = await action();
      setStatus({ kind: 'ok', message: successMessage });
      await refresh();
      onChanged?.();
      return result;
    } catch (err) {
      setStatus({ kind: 'error', message: err.message });
      if (err.details?.length) setErrors(err.details);
      return null;
    } finally {
      setBusy(false);
    }
  }, [refresh, onChanged]);

  const save = useCallback(async () => {
    const document = draftToDocument(draft);

    const result = await run(
      () => (editingId ? updateStrategy(editingId, document) : createStrategy(document)),
      editingId ? 'Updated' : 'Saved',
    );

    if (result) setEditingId(result.id);
    return result;
  }, [draft, editingId, run]);

  const remove = useCallback(async (id) => {
    const result = await run(() => deleteStrategy(id), 'Deleted');
    if (result && id === editingId) reset();
    return result;
  }, [editingId, reset, run]);

  const start = useCallback((id) => run(() => startStrategy(id), 'Running'), [run]);

  return {
    saved,
    draft,
    editingId,
    errors,
    rowErrors: errorsByRow(errors, draft),
    complete: isDraftComplete(draft) && draft.name.trim() !== '',
    valid: touched && errors.length === 0 && isDraftComplete(draft) && draft.name.trim() !== '',
    status,
    busy,
    setField,
    setCombinator,
    setRowField,
    setOperand,
    setParamField,
    addParam,
    removeParam,
    addRow,
    removeRow,
    load,
    reset,
    save,
    remove,
    start,
  };
}
