import { Router } from 'express';
import { SYMBOL } from '../constants/binance.js';
import {
  DEFAULT_FEE_BPS,
  DEFAULT_SLIPPAGE_BPS,
  WALK_FORWARD_MAX_CANDIDATES,
  WALK_FORWARD_MIN_BARS,
  WALK_FORWARD_OBJECTIVES,
  WALK_FORWARD_TEST_BARS,
  WALK_FORWARD_TRAIN_BARS,
} from '../constants/backtest.js';
import { STARTING_BALANCE } from '../constants/broker.js';
import { ERROR_CODE, HTTP_STATUS } from '../constants/http.js';
import { SQL_SELECT_STRATEGY } from '../constants/sql.js';
import { isKnownTimeframe } from '../constants/timeframes.js';
import { pool } from '../db.js';
import { DEFAULT_FILL_MODEL, FILL_MODELS, isKnownFillModel } from '../backtest/fills.js';
import { getRun, listRuns, saveRun } from '../backtest/store.js';
import { spawnBacktest } from '../utils/backtest/spawn.js';
import { asyncHandler } from '../utils/http/asyncHandler.js';
import { ApiError } from '../utils/http/errors.js';
import { validateStrategyDocument } from '../utils/strategies/dsl/validate.js';

export const backtestRouter = Router();

const bad = (message) => ApiError.badRequest(ERROR_CODE.INVALID_BODY, message);

const parseBps = (raw, fallback, name) => {
  if (raw === undefined || raw === null) return fallback;

  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0 || value > 1_000) {
    throw bad(`${name} must be between 0 and 1000 basis points`);
  }
  return value;
};

const parseTime = (raw, name) => {
  if (raw === undefined || raw === null) return undefined;

  const value = typeof raw === 'number' ? raw : Date.parse(raw);
  if (!Number.isFinite(value)) throw bad(`${name} must be a timestamp or ISO date`);
  return value;
};

/** The document either comes inline or is loaded by id. */
const resolveDocument = async (body) => {
  if (body.document) return body.document;

  if (body.strategyId === undefined) throw bad('Provide either strategyId or document');

  const id = Number(body.strategyId);
  if (!Number.isInteger(id) || id <= 0) throw bad('strategyId must be a positive integer');

  const { rows } = await pool.query(SQL_SELECT_STRATEGY, [id]);
  if (rows.length === 0) throw ApiError.notFound(`No strategy with id ${id}`);

  return rows[0].document;
};

/** Everything a backtest and a walk-forward have in common. */
const parseRun = async (body) => {
  const document = await resolveDocument(body);

  // Validated here as well as on save: an inline document has never been
  // through the strategies table, and a saved one may have gone stale.
  const { valid, errors } = validateStrategyDocument(document);
  if (!valid) {
    const error = ApiError.badRequest(ERROR_CODE.INVALID_DOCUMENT, errors[0].message);
    error.details = errors;
    throw error;
  }

  const interval = body.interval ?? document.timeframe;
  if (!isKnownTimeframe(interval)) throw bad(`Unknown timeframe "${interval}"`);

  const fillModel = body.fillModel ?? DEFAULT_FILL_MODEL;
  if (!isKnownFillModel(fillModel)) throw bad(`fillModel must be one of: ${FILL_MODELS.join(', ')}`);

  return {
    document,
    symbol: String(body.symbol ?? SYMBOL).toUpperCase(),
    interval,
    from: parseTime(body.from, 'from'),
    to: parseTime(body.to, 'to'),
    startingBalance: String(body.startingBalance ?? STARTING_BALANCE),
    feeBps: parseBps(body.feeBps, DEFAULT_FEE_BPS, 'feeBps'),
    slippageBps: parseBps(body.slippageBps, DEFAULT_SLIPPAGE_BPS, 'slippageBps'),
    fillModel,
  };
};

const parseBars = (raw, fallback, name) => {
  const value = raw ?? fallback;
  if (!Number.isInteger(value) || value < WALK_FORWARD_MIN_BARS) {
    throw bad(`${name} must be a whole number of at least ${WALK_FORWARD_MIN_BARS}`);
  }
  return value;
};

/** { paramName: [values] }, naming only params the document declares. */
const parseGrid = (raw, document) => {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw)) throw bad('grid must be an object of { param: [values] }');

  let combinations = 1;

  for (const [name, values] of Object.entries(raw)) {
    if (!Object.hasOwn(document.params ?? {}, name)) throw bad(`Strategy has no param "${name}"`);
    if (!Array.isArray(values) || values.length === 0 || !values.every(Number.isFinite)) {
      throw bad(`grid.${name} must be a non-empty list of numbers`);
    }
    combinations *= values.length;
  }

  if (combinations > WALK_FORWARD_MAX_CANDIDATES) {
    throw bad(`${combinations} combinations is over the ${WALK_FORWARD_MAX_CANDIDATES} limit`);
  }

  return raw;
};

/** RangeError and TypeError come from bad input (no data, too few bars): a 400. */
const runInWorker = async (params) => {
  try {
    return await spawnBacktest(params);
  } catch (err) {
    if (err.kind === 'RangeError' || err.kind === 'TypeError') throw bad(err.message);
    throw err;
  }
};

/**
 * POST /api/backtest
 * { strategyId | document, symbol?, interval?, from?, to?, startingBalance?,
 *   feeBps?, slippageBps?, fillModel? }
 */
backtestRouter.post('/backtest', asyncHandler(async (req, res) => {
  const payload = await runInWorker(await parseRun(req.body ?? {}));
  const id = saveRun(payload);

  res.status(HTTP_STATUS.OK).json({ id, ...payload });
}));

/**
 * POST /api/backtest/walk-forward
 * The backtest body, plus { grid?, trainBars?, testBars?, objective? }.
 */
backtestRouter.post('/backtest/walk-forward', asyncHandler(async (req, res) => {
  const body = req.body ?? {};
  const run = await parseRun(body);

  const objective = body.objective ?? WALK_FORWARD_OBJECTIVES[0];
  if (!WALK_FORWARD_OBJECTIVES.includes(objective)) {
    throw bad(`objective must be one of: ${WALK_FORWARD_OBJECTIVES.join(', ')}`);
  }

  const payload = await runInWorker({
    ...run,
    mode: 'walk-forward',
    grid: parseGrid(body.grid, run.document),
    trainBars: parseBars(body.trainBars, WALK_FORWARD_TRAIN_BARS, 'trainBars'),
    testBars: parseBars(body.testBars, WALK_FORWARD_TEST_BARS, 'testBars'),
    objective,
  });

  res.status(HTTP_STATUS.OK).json(payload);
}));

/** GET /api/backtest - the runs still in memory, newest first. */
backtestRouter.get('/backtest', (req, res) => {
  res.status(HTTP_STATUS.OK).json({ runs: listRuns() });
});

/** GET /api/backtest/:id - a completed run in full. */
backtestRouter.get('/backtest/:id', (req, res) => {
  const run = getRun(req.params.id);
  if (!run) throw ApiError.notFound(`No backtest run ${req.params.id}`);

  res.status(HTTP_STATUS.OK).json(run);
});
