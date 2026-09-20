import { Router } from 'express';
import { SYMBOL } from '../constants/binance.js';
import { MIN_QUANTITY, SIDE } from '../constants/broker.js';
import { HTTP_STATUS } from '../constants/http.js';
import { closeManualLot, getBroker, placeManualOrder } from '../strategyRunner.js';
import { asyncHandler } from '../utils/http/asyncHandler.js';

export const ordersRouter = Router();

const bad = (res, code, message) =>
  res.status(HTTP_STATUS.BAD_REQUEST).json({ error: { code, message } });

/**
 * POST /api/orders - place one order by hand, filled at the last seen price.
 *
 * Goes through the same executeSignal() the strategies use, so a manual fill is
 * persisted, broadcast and blottered identically. Nothing here touches the
 * broker directly; a second path into position accounting is how the two drift.
 */
ordersRouter.post(
  '/orders',
  asyncHandler(async (req, res) => {
    const { side, quantity = null } = req.body ?? {};

    if (side !== SIDE.BUY && side !== SIDE.SELL) {
      return bad(res, 'INVALID_SIDE', `side must be "${SIDE.BUY}" or "${SIDE.SELL}"`);
    }

    // null means "as many as the cash affords" - the same thing a signal means.
    if (quantity !== null && (!Number.isInteger(quantity) || quantity < MIN_QUANTITY)) {
      return bad(res, 'INVALID_QUANTITY', `quantity must be a whole number of at least ${MIN_QUANTITY}`);
    }

    const result = await placeManualOrder({ signal: side, symbol: SYMBOL, quantity });

    // A rejection is a normal outcome, not a failure - 200 with accepted:false,
    // so the client renders the reason rather than an error banner.
    res.status(HTTP_STATUS.OK).json({ order: result, account: getBroker()?.getSummary() ?? null });
  })
);

/** POST /api/positions/:lotId/close - close one lot, either direction. */
ordersRouter.post(
  '/positions/:lotId/close',
  asyncHandler(async (req, res) => {
    const lotId = Number(req.params.lotId);
    if (!Number.isInteger(lotId)) return bad(res, 'INVALID_LOT', 'lot id must be a whole number');

    const result = await closeManualLot(lotId);
    res.status(HTTP_STATUS.OK).json({ order: result, account: getBroker()?.getSummary() ?? null });
  })
);

/** GET /api/orders/quote - what a manual order would fill at, right now. */
ordersRouter.get('/orders/quote', (req, res) => {
  const broker = getBroker();

  res.status(HTTP_STATUS.OK).json({
    symbol: SYMBOL,
    price: broker?.getMark(SYMBOL) ?? null,
    balance: broker?.getBalance() ?? null,
    openLots: broker?.lotsFor(SYMBOL).length ?? 0,
  });
});
