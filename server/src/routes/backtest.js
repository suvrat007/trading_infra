import { Router } from 'express';
import { SYMBOL } from '../constants/binance.js';
import { DEFAULT_FEE_BPS, DEFAULT_SLIPPAGE_BPS } from '../constants/backtest.js';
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

/**
 * POST /api/backtest
 * { strategyId | document, symbol?, interval?, from?, to?, startingBalance?,
 *   feeBps?, slippageBps?, fillModel? }
 */
backtestRouter.post('/backtest', asyncHandler(async (req, res) => {
  const body = req.body ?? {};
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

  const params = {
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

  try {
    const payload = await spawnBacktest(params);
    const id = saveRun(payload);

    res.status(HTTP_STATUS.OK).json({ id, ...payload });
  } catch (err) {
    // RangeError from the loader is the caller asking for data that is not
    // there — a 400, not a server fault.
    if (err.kind === 'RangeError' || err.kind === 'TypeError') throw bad(err.message);
    throw err;
  }
}));

/** GET /api/backtest — the runs still in memory, newest first. */
backtestRouter.get('/backtest', (req, res) => {
  res.status(HTTP_STATUS.OK).json({ runs: listRuns() });
});

/** GET /api/backtest/:id — a completed run in full. */
backtestRouter.get('/backtest/:id', (req, res) => {
  const run = getRun(req.params.id);
  if (!run) throw ApiError.notFound(`No backtest run ${req.params.id}`);

  res.status(HTTP_STATUS.OK).json(run);
});
