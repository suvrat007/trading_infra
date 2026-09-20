/**
 * Translates between the editor's flat rows and the nested rule document.
 *
 * The DSL allows arbitrary nesting; this editor exposes ONE level - a list of
 * conditions joined by all/any. That covers nearly every hand-written strategy
 * and keeps the UI a table instead of a tree. A document the editor cannot
 * represent still loads and runs; it is just shown as read-only JSON.
 */

// Ordered so the plain comparisons come first - they are what people reach for.
// Each label completes the sentence "when <left> ___ <right>".
export const OPERATORS = [
  { id: '>', label: 'is above' },
  { id: '<', label: 'is below' },
  { id: '>=', label: 'is at or above' },
  { id: '<=', label: 'is at or below' },
  { id: 'cross:above', label: 'crosses up through' },
  { id: 'cross:below', label: 'crosses down through' },
];

export const PRICE_FIELDS = ['open', 'high', 'low', 'close', 'volume'];

/** Sentinel for the "a fixed number" choice, which has no value of its own. */
export const CONST_OPTION = '#const';

/** An operand as one dropdown value: 'price:close', 'indicator:vwap20', '#const'. */
export const operandOption = (kind, value) => {
  if (kind === 'const') return CONST_OPTION;
  return value === '' ? '' : `${kind}:${value}`;
};

let nextRowId = 1;
let nextParamId = 1;

/**
 * Params as an ordered list, not an object.
 *
 * Renaming a key in place would reorder an object and make the rows jump under
 * the cursor. A list with a stable id per row survives editing the name.
 */
export const emptyParam = () => ({ paramId: nextParamId++, name: '', value: '' });

const paramsToRows = (params) =>
  Object.entries(params ?? {}).map(([name, value]) => ({
    paramId: nextParamId++, name, value: String(value),
  }));

const rowsToParams = (rows = []) => {
  const params = {};

  for (const row of rows) {
    const name = row.name.trim();
    if (name !== '') params[name] = Number(row.value);
  }

  return params;
};

/** Declared param names, for the operand dropdown. */
export const paramNames = (rows = []) =>
  rows.map((row) => row.name.trim()).filter((name) => name !== '');

/**
 * A new row starts as "when price close is above ___" - a readable sentence
 * with exactly one blank. Starting blank on both sides asked the user to
 * understand the whole grammar before they could fill in anything.
 */
export const emptyRow = (indicator = '') => ({
  rowId: nextRowId++,
  leftKind: indicator ? 'indicator' : 'price',
  leftValue: indicator || 'close',
  op: '>',
  rightKind: 'const',
  rightValue: '',
});

const toOperand = (kind, value) => {
  if (kind === 'const') return { const: Number(value) };
  return { [kind]: value };
};

const fromOperand = (operand) => {
  const [kind, value] = Object.entries(operand ?? {})[0] ?? ['indicator', ''];
  return { kind, value: String(value) };
};

export const rowToNode = (row) => {
  const left = toOperand(row.leftKind, row.leftValue);
  const right = toOperand(row.rightKind, row.rightValue);

  if (row.op.startsWith('cross:')) {
    return { cross: row.op.slice('cross:'.length), left, right };
  }
  return { compare: row.op, left, right };
};

const nodeToRow = (node) => {
  const left = fromOperand(node.left);
  const right = fromOperand(node.right);

  return {
    rowId: nextRowId++,
    leftKind: left.kind,
    leftValue: left.value,
    op: node.cross ? `cross:${node.cross}` : node.compare,
    rightKind: right.kind,
    rightValue: right.value,
  };
};

const isCondition = (node) => Boolean(node && (node.cross || node.compare));

/**
 * A tree this editor can round-trip: one all/any of cross/compare nodes, OR a
 * single bare condition.
 *
 * The bare form matters - most hand-written strategies are one rule, and the
 * DSL does not require a wrapper. Rejecting it made three of the four seeded
 * examples uneditable, and treeToSection quietly returned an EMPTY section for
 * them, so anything that slipped past this check would have been saved blank.
 */
const isFlatTree = (tree) => {
  if (!tree || typeof tree !== 'object') return false;

  const key = ['all', 'any'].find((k) => Array.isArray(tree[k]));
  if (!key) return isCondition(tree);

  return tree[key].length > 0 && tree[key].every(isCondition);
};

export const isEditable = (document) =>
  isFlatTree(document?.entry) && isFlatTree(document?.exit);

/** A bare condition becomes an `all` of one - same meaning, editable shape. */
const treeToSection = (tree) => {
  if (isCondition(tree)) return { combinator: 'all', rows: [nodeToRow(tree)] };

  const combinator = Array.isArray(tree?.any) ? 'any' : 'all';
  return { combinator, rows: (tree?.[combinator] ?? []).map(nodeToRow) };
};

export const sectionToTree = (section) => ({
  [section.combinator]: section.rows.map(rowToNode),
});

export const emptyDraft = (timeframe = '1m') => ({
  name: '',
  description: '',
  timeframe,
  params: [],
  entry: { combinator: 'all', rows: [emptyRow()] },
  exit: { combinator: 'any', rows: [emptyRow()] },
});

export const documentToDraft = (document) => ({
  name: document.name,
  description: document.description ?? '',
  timeframe: document.timeframe,
  params: paramsToRows(document.params),
  entry: treeToSection(document.entry),
  exit: treeToSection(document.exit),
});

/**
 * Anything the editor does not carry here is DESTROYED on save. `params` and
 * `description` were both being dropped, which turned loading an example
 * strategy and pressing Update into a silent corruption - the conditions still
 * referred to a param the document no longer declared.
 */
export const draftToDocument = (draft) => {
  const params = rowsToParams(draft.params);
  const description = draft.description?.trim() ?? '';

  return {
    name: draft.name.trim(),
    ...(description === '' ? {} : { description }),
    timeframe: draft.timeframe,
    ...(Object.keys(params).length === 0 ? {} : { params }),
    entry: sectionToTree(draft.entry),
    exit: sectionToTree(draft.exit),
  };
};

/** Both sides picked. An unfinished row is incomplete, not wrong. */
export const isRowComplete = (row) =>
  String(row.leftValue).trim() !== '' && String(row.rightValue).trim() !== '';

export const isDraftComplete = (draft) =>
  ['entry', 'exit'].every((side) => draft[side].rows.every(isRowComplete));

/**
 * Validation errors keyed by the row they belong to, e.g. 'entry.all[1]'.
 *
 * Rows the user has not finished are SKIPPED. The server is right that a blank
 * operand is not an indicator, but shouting "unknown indicator" at someone who
 * has not chosen one yet is noise - the disabled Save button says it instead.
 */
export const errorsByRow = (errors, draft) => {
  const map = { entry: {}, exit: {}, document: [] };
  const nameBlank = draft.name.trim() === '';

  for (const error of errors) {
    const match = /^(entry|exit)\.(all|any)\[(\d+)\]/.exec(error.path ?? '');

    if (!match) {
      if (!(nameBlank && error.path === 'name')) map.document.push(error);
      continue;
    }

    const [, side, , index] = match;
    const row = draft[side].rows[Number(index)];
    if (!row || !isRowComplete(row)) continue;

    (map[side][row.rowId] ??= []).push(error);
  }

  return map;
};
