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
 * Virtual broker. No DB handle, no pipeline imports — replayable in a test.
 * Long or short, one position per symbol, perfect instant fills. A short
 * reserves the same cash a long does — full collateral, no margin.
 */
export class PaperBroker {
  /** `clock` is injectable so a backtest stamps trades with the candle's time,
   *  not the wall clock — otherwise two identical runs differ. */
  constructor({ startingBalance = STARTING_BALANCE, clock = Date.now } = {}) {
    this.startingBalance = parseMoney(startingBalance);
    if (this.startingBalance < 0n) throw new TypeError('startingBalance cannot be negative');

    this.clock = clock;

    this.cash = this.startingBalance;
    this.positions = new Map();
    this.marks = new Map();
    this.trades = [];
    this.nextTradeId = 1;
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
   * BUY and SELL are actions, not directions — what they do depends on what is
   * already held. Flat: BUY opens a long, SELL opens a short. Holding: the same
   * side adds, the opposite side closes.
   *
   * @param {string} price candle close as a string, never a float.
   * @param {number|null} quantity units; null means every unit the collateral
   *   affords, which is what a strategy signal has always meant.
   * @param {boolean} add buy or sell INTO a position already held, averaging
   *   the entry. Off by default.
   * @param {boolean} allowShort let SELL on a flat book open a short. Off by
   *   default, because a strategy signalling SELL before it ever bought has
   *   always meant "nothing to close" — flipping that would silently rewrite
   *   what every existing strategy and backtest does.
   */
  executeOrder(signal, price, symbol, { quantity = null, add = false, allowShort = false } = {}) {
    const { rejection, priceScaled } = validateOrder(signal, price, symbol);
    if (rejection) return rejection;

    this.marks.set(symbol, priceScaled);

    const existing = this.positions.get(symbol);

    if (!existing) {
      if (signal === SIDE.BUY) return this.#open(symbol, priceScaled, quantity, SIDE.BUY);

      return allowShort
        ? this.#open(symbol, priceScaled, quantity, SIDE.SELL)
        : reject(REJECT_REASON.NO_POSITION, `No open position in ${symbol}`);
    }

    if (existing.side !== signal) return this.#close(symbol, priceScaled);

    if (!add) {
      return existing.side === SIDE.BUY
        ? reject(REJECT_REASON.ALREADY_LONG, `Already long ${existing.quantity} ${symbol}`)
        : reject(REJECT_REASON.ALREADY_SHORT, `Already short ${existing.quantity} ${symbol}`);
    }

    return this.#addTo(existing, priceScaled, quantity);
  }

  /**
   * Open a position, long or short.
   *
   * A short reserves the SAME cash a long would. Full collateral rather than
   * margin, and it is what keeps `cash = starting - costBasis + realizedPnl`
   * true in both directions, so restore() and the books need no notion of side.
   */
  #open(symbol, priceScaled, requested, side) {
    // BigInt division floors — that is the whole-units rule, for free.
    const affordable = affordableUnits(this.cash, priceScaled);
    const quantity = requested === null ? affordable : requested;

    if (quantity < MIN_QUANTITY) {
      return reject(REJECT_REASON.INSUFFICIENT_FUNDS,
        `${formatMoney(this.cash)} cannot cover ${MIN_QUANTITY} ${symbol} at ${formatMoney(priceScaled)}`);
    }

    // Asked for more than the cash covers. Say what it does cover rather than
    // quietly filling a smaller order than the one that was placed.
    if (quantity > affordable) {
      return reject(REJECT_REASON.INSUFFICIENT_FUNDS,
        `${formatMoney(this.cash)} covers at most ${affordable} ${symbol} at ${formatMoney(priceScaled)}`);
    }

    const cost = notional(priceScaled, quantity);
    if (cost > this.cash) {
      return reject(REJECT_REASON.INSUFFICIENT_FUNDS, 'Cost exceeds available cash');
    }

    this.cash -= cost;

    const position = { symbol, side, quantity, entryPrice: priceScaled, openedAt: this.clock() };
    this.positions.set(symbol, position);

    return {
      accepted: true,
      side,
      action: side === SIDE.BUY ? 'OPEN_LONG' : 'OPEN_SHORT',
      symbol,
      quantity,
      price: formatMoney(priceScaled),
      cost: formatMoney(cost),
      balance: formatMoney(this.cash),
      position: this.#describe(position),
    };
  }

  /**
   * Buy or sell more of something already held, at a size-weighted average.
   *
   * The invariant that matters is `entryPrice x quantity === cash reserved`.
   * Restored cash is DERIVED from that product, so if the blended price were
   * merely close, the books would disagree with the balance a little more on
   * every add. The blend is rounded up and the charge taken from the rounded
   * basis, not the raw notional — the two differ by under a ten-millionth of a
   * cent, and that difference is paid, not invented.
   */
  #addTo(position, priceScaled, requested) {
    const affordable = affordableUnits(this.cash, priceScaled);
    const quantity = requested === null ? affordable : requested;

    if (quantity < MIN_QUANTITY) {
      return reject(REJECT_REASON.INSUFFICIENT_FUNDS,
        `${formatMoney(this.cash)} cannot cover ${MIN_QUANTITY} more ${position.symbol}`);
    }

    const previousBasis = notional(position.entryPrice, position.quantity);
    const newQuantity = position.quantity + quantity;

    const blended = ceilDiv(previousBasis + notional(priceScaled, quantity), BigInt(newQuantity));
    const cost = notional(blended, newQuantity) - previousBasis;

    if (cost > this.cash) {
      return reject(REJECT_REASON.INSUFFICIENT_FUNDS,
        `${formatMoney(this.cash)} does not cover ${formatMoney(cost)}`);
    }

    this.cash -= cost;
    position.quantity = newQuantity;
    position.entryPrice = blended;

    return {
      accepted: true,
      side: position.side,
      action: position.side === SIDE.BUY ? 'ADD_LONG' : 'ADD_SHORT',
      symbol: position.symbol,
      quantity,
      price: formatMoney(priceScaled),
      cost: formatMoney(cost),
      balance: formatMoney(this.cash),
      position: this.#describe(position),
    };
  }

  /**
   * Close whatever is held, whole.
   *
   * Both directions return the reserved collateral plus the PnL. For a long
   * that is the sale proceeds; for a short it is the collateral plus what the
   * price fell by. One expression, so the two cannot drift apart.
   */
  #close(symbol, priceScaled) {
    const position = this.positions.get(symbol);

    // Normal: a strategy's first crossover often sells into a flat book.
    if (!position) return reject(REJECT_REASON.NO_POSITION, `No open position in ${symbol}`);

    const quantity = BigInt(position.quantity);
    const long = position.side === SIDE.BUY;

    const pnl = long
      ? (priceScaled - position.entryPrice) * quantity
      : (position.entryPrice - priceScaled) * quantity;

    const returned = notional(position.entryPrice, position.quantity) + pnl;

    this.cash += returned;
    this.positions.delete(symbol);

    const trade = {
      id: this.nextTradeId++,
      symbol,
      side: position.side, // direction of the position that closed
      quantity: position.quantity,
      entryPrice: position.entryPrice,
      exitPrice: priceScaled,
      pnl,
      openedAt: position.openedAt,
      closedAt: this.clock(),
    };
    this.trades.push(trade);

    return {
      accepted: true,
      side: long ? SIDE.SELL : SIDE.BUY, // the action taken, not the position
      action: long ? 'CLOSE_LONG' : 'COVER_SHORT',
      symbol,
      quantity: position.quantity,
      price: formatMoney(priceScaled),
      proceeds: formatMoney(returned),
      balance: formatMoney(this.cash),
      trade: describeTrade(trade),
    };
  }

  #describe(position) {
    return describePosition(position, this.marks.get(position.symbol));
  }

  /** Liquidate at the last seen price — an unwatched open position is worse. */
  closeAllPositions() {
    const results = [];

    for (const symbol of [...this.positions.keys()]) {
      const mark = this.marks.get(symbol);

      if (!mark) {
        results.push(reject(REJECT_REASON.NO_MARK_PRICE,
          `No price seen for ${symbol}; cannot value the position`));
        continue;
      }

      results.push(this.#close(symbol, mark));
    }

    return results;
  }

  hasPosition(symbol) {
    return this.positions.has(symbol);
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
      this.positions.set(position.symbol, position);
    }

    this.nextTradeId = this.trades.reduce((max, t) => Math.max(max, t.id), 0) + 1;
    this.cash = this.startingBalance
      - costBasisOf(this.positions.values())
      + realizedPnlOf(this.trades);

    if (this.cash < 0n) {
      throw new Error(`Restored cash is negative (${formatMoney(this.cash)}); books are inconsistent`);
    }

    return this.getSummary();
  }

  /** Uninvested cash, not equity — see getSummary(). */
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
