import { MIN_QUANTITY, REJECT_REASON, SIDE, STARTING_BALANCE } from './constants/broker.js';
import { affordableUnits, ceilDiv, formatMoney, notional, parseMoney } from './utils/broker/money.js';
import { describePosition, describeTrade } from './utils/broker/describe.js';
import { reject, validateOrder } from './utils/broker/orders.js';
import {
  costBasisOf,
  marketValueOf,
  parsePositionRows,
  parseTradeRows,
  realizedPnlOf,
} from './utils/broker/books.js';

/**
 * Virtual broker. No DB handle, no pipeline imports - replayable in a test.
 *
 * The book is a list of LOTS, keyed by lot id rather than by symbol: a person
 * can hold several independent trades in the same market, long and short at the
 * same time, each with its own entry and each closed on its own. A short
 * reserves the same cash a long does - full collateral, no margin.
 *
 * Strategies still get one lot per symbol. Everything below that opens a second
 * lot is behind `manual`, because a strategy that signalled BUY on every
 * crossing would otherwise stack lots forever instead of being refused, and
 * every stored backtest result would silently change meaning.
 */
export class PaperBroker {
  /** `clock` is injectable so a backtest stamps trades with the candle's time,
   *  not the wall clock - otherwise two identical runs differ. */
  constructor({ startingBalance = STARTING_BALANCE, clock = Date.now } = {}) {
    this.startingBalance = parseMoney(startingBalance);
    if (this.startingBalance < 0n) throw new TypeError('startingBalance cannot be negative');

    this.clock = clock;

    this.cash = this.startingBalance;
    this.positions = new Map();
    this.marks = new Map();
    this.trades = [];
    this.nextTradeId = 1;
    this.nextLotId = 1;
  }

  /** Every open lot in one symbol. Empty when flat. */
  lotsFor(symbol) {
    return [...this.positions.values()].filter((lot) => lot.symbol === symbol);
  }

  mark(symbol, price) {
    const scaled = parseMoney(price);
    if (scaled > 0n) this.marks.set(symbol, scaled);
  }

  /** Last seen price for a symbol, or null. Manual orders fill at this. */
  getMark(symbol) {
    const scaled = this.marks.get(symbol);
    return scaled === undefined ? null : formatMoney(scaled);
  }

  /**
   * @param {string} price candle close as a string, never a float.
   * @param {number|null} quantity units; null means every unit the collateral
   *   affords, which is what a strategy signal has always meant.
   * @param {boolean} manual placed by a person rather than by a strategy. A
   *   person may hold several lots at once and may open a short; a strategy
   *   may do neither, so its behaviour is byte-identical to before.
   *
   * Strategy path: BUY opens if flat, else ALREADY_LONG. SELL closes the lot,
   * else NO_POSITION. Manual path: BUY opens a long lot, SELL opens a short
   * lot, always. Manual closes go through closeLot(), which names the one.
   */
  executeOrder(signal, price, symbol, options = {}) {
    const { rejection, priceScaled } = validateOrder(signal, price, symbol);
    if (rejection) return rejection;

    this.marks.set(symbol, priceScaled);
    return this.#settle(this.planOrder(signal, price, symbol, options));
  }

  /**
   * What an order WOULD do, without doing it: `{ result, commit }`.
   *
   * Live trading saves `result` first and calls `commit` only once that worked,
   * so a failed write leaves the book as it was. A plan is only good until the
   * next commit - callers must run them one at a time.
   */
  planOrder(signal, price, symbol, { quantity = null, manual = false } = {}) {
    const { rejection, priceScaled } = validateOrder(signal, price, symbol);
    if (rejection) return this.#refused(rejection);

    if (manual) return this.#planOpen(symbol, priceScaled, quantity, signal);

    const [lot] = this.lotsFor(symbol);

    if (signal === SIDE.SELL) {
      return lot
        ? this.#planClose(lot, priceScaled)
        : this.#refused(reject(REJECT_REASON.NO_POSITION, `No open position in ${symbol}`));
    }

    return lot
      ? this.#refused(reject(REJECT_REASON.ALREADY_LONG, `Already long ${lot.quantity} ${symbol}`))
      : this.#planOpen(symbol, priceScaled, quantity, SIDE.BUY);
  }

  /** Close one named lot at `price`. The only way a manual position is closed. */
  closeLot(lotId, price) {
    const plan = this.planCloseLot(lotId, price);
    if (plan.result.accepted) this.mark(plan.result.symbol, price);
    return this.#settle(plan);
  }

  /** closeLot(), planned but not applied. See planOrder(). */
  planCloseLot(lotId, price) {
    const lot = this.positions.get(lotId);
    if (!lot) return this.#refused(reject(REJECT_REASON.NO_POSITION, `No open lot ${lotId}`));

    const { rejection, priceScaled } = validateOrder(SIDE.SELL, price, lot.symbol);
    return rejection ? this.#refused(rejection) : this.#planClose(lot, priceScaled);
  }

  #refused(result) {
    return { result, commit: () => {} };
  }

  #settle({ result, commit }) {
    commit();
    return result;
  }

  /**
   * Open a position, long or short.
   *
   * A short reserves the SAME cash a long would. Full collateral rather than
   * margin, and it is what keeps `cash = starting - costBasis + realizedPnl`
   * true in both directions, so restore() and the books need no notion of side.
   */
  #planOpen(symbol, priceScaled, requested, side) {
    // BigInt division floors - that is the whole-units rule, for free.
    const affordable = affordableUnits(this.cash, priceScaled);
    const quantity = requested === null ? affordable : requested;

    if (quantity < MIN_QUANTITY) {
      return this.#refused(reject(REJECT_REASON.INSUFFICIENT_FUNDS,
        `${formatMoney(this.cash)} cannot cover ${MIN_QUANTITY} ${symbol} at ${formatMoney(priceScaled)}`));
    }

    // Asked for more than the cash covers. Say what it does cover rather than
    // quietly filling a smaller order than the one that was placed.
    if (quantity > affordable) {
      return this.#refused(reject(REJECT_REASON.INSUFFICIENT_FUNDS,
        `${formatMoney(this.cash)} covers at most ${affordable} ${symbol} at ${formatMoney(priceScaled)}`));
    }

    const cost = notional(priceScaled, quantity);
    if (cost > this.cash) {
      return this.#refused(reject(REJECT_REASON.INSUFFICIENT_FUNDS, 'Cost exceeds available cash'));
    }

    const position = {
      id: this.nextLotId,
      symbol, side, quantity, entryPrice: priceScaled, openedAt: this.clock(),
    };

    const commit = () => {
      this.cash -= cost;
      this.nextLotId = position.id + 1;
      this.positions.set(position.id, position);
    };

    const result = {
      accepted: true,
      side,
      action: side === SIDE.BUY ? 'OPEN_LONG' : 'OPEN_SHORT',
      symbol,
      quantity,
      price: formatMoney(priceScaled),
      cost: formatMoney(cost),
      balance: formatMoney(this.cash - cost),
      position: this.#describe(position),
    };

    return { result, commit };
  }

  /**
   * Close one lot, whole.
   *
   * Both directions return the reserved collateral plus the PnL. For a long
   * that is the sale proceeds; for a short it is the collateral plus what the
   * price fell by. One expression, so the two cannot drift apart.
   */
  #planClose(position, priceScaled) {
    const symbol = position.symbol;
    const quantity = BigInt(position.quantity);
    const long = position.side === SIDE.BUY;

    const pnl = long
      ? (priceScaled - position.entryPrice) * quantity
      : (position.entryPrice - priceScaled) * quantity;

    const returned = notional(position.entryPrice, position.quantity) + pnl;

    const trade = {
      id: this.nextTradeId,
      lotId: position.id,
      symbol,
      side: position.side, // direction of the position that closed
      quantity: position.quantity,
      entryPrice: position.entryPrice,
      exitPrice: priceScaled,
      pnl,
      openedAt: position.openedAt,
      closedAt: this.clock(),
    };

    const commit = () => {
      this.cash += returned;
      this.nextTradeId = trade.id + 1;
      this.positions.delete(position.id);
      this.trades.push(trade);
    };

    const result = {
      accepted: true,
      side: long ? SIDE.SELL : SIDE.BUY, // the action taken, not the position
      action: long ? 'CLOSE_LONG' : 'COVER_SHORT',
      symbol,
      quantity: position.quantity,
      price: formatMoney(priceScaled),
      proceeds: formatMoney(returned),
      balance: formatMoney(this.cash + returned),
      trade: describeTrade(trade),
    };

    return { result, commit };
  }

  #describe(position) {
    return describePosition(position, this.marks.get(position.symbol));
  }

  /** Liquidate at the last seen price - an unwatched open position is worse. */
  closeAllPositions() {
    const results = [];

    for (const lot of [...this.positions.values()]) {
      const mark = this.marks.get(lot.symbol);

      if (!mark) {
        results.push(reject(REJECT_REASON.NO_MARK_PRICE,
          `No price seen for ${lot.symbol}; cannot value the position`));
        continue;
      }

      results.push(this.#settle(this.#planClose(lot, mark)));
    }

    return results;
  }

  /** Any lot at all in this symbol - what a strategy means by "am I in?". */
  hasPosition(symbol) {
    return this.lotsFor(symbol).length > 0;
  }

  getPositions() {
    return [...this.positions.values()].map((position) => this.#describe(position));
  }

  getTrades() {
    return this.trades.map(describeTrade);
  }

  /**
   * Cash is DERIVED, not stored: starting - open cost basis + realized PnL.
   * Both terms come from the tables, so the balance cannot disagree with them.
   */
  restore({ positions = [], trades = [] }) {
    this.positions.clear();
    this.trades = parseTradeRows(trades);

    for (const position of parsePositionRows(positions)) {
      this.positions.set(position.id, position);
    }

    this.nextTradeId = this.trades.reduce((max, t) => Math.max(max, t.id), 0) + 1;
    this.nextLotId = [...this.positions.keys()].reduce((max, id) => Math.max(max, id), 0) + 1;
    this.cash = this.startingBalance
      - costBasisOf(this.positions.values())
      + realizedPnlOf(this.trades);

    if (this.cash < 0n) {
      throw new Error(`Restored cash is negative (${formatMoney(this.cash)}); books are inconsistent`);
    }

    return this.getSummary();
  }

  /** Uninvested cash, not equity - see getSummary(). */
  getBalance() {
    return formatMoney(this.cash);
  }

  /** Cash + market value. Balance alone drops on every buy, which is not a loss. */
  getSummary() {
    const positionValue = marketValueOf(this.positions.values(), this.marks);
    const equity = this.cash + positionValue;

    return {
      startingBalance: formatMoney(this.startingBalance),
      balance: formatMoney(this.cash),
      positionValue: formatMoney(positionValue),
      equity: formatMoney(equity),
      realizedPnl: formatMoney(realizedPnlOf(this.trades)),
      unrealizedPnl: formatMoney(positionValue - costBasisOf(this.positions.values())),
      totalPnl: formatMoney(equity - this.startingBalance),
      openPositions: this.positions.size,
      closedTrades: this.trades.length,
    };
  }
}
