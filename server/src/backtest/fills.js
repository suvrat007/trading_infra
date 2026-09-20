/**
 * When a signal actually fills.
 *
 * A strategy decides on the CLOSE of bar N - a price it could not have known
 * until the bar ended. Filling at that same close is look-ahead: free money
 * that compounds across a backtest and does not exist live.
 *
 * NEXT_OPEN is the honest default. CLOSE is kept only so the difference can be
 * measured rather than asserted.
 */
export const FILL_MODEL = Object.freeze({
  NEXT_OPEN: 'next_open',
  CLOSE: 'close',
});

export const FILL_MODELS = Object.freeze(Object.values(FILL_MODEL));

export const DEFAULT_FILL_MODEL = FILL_MODEL.NEXT_OPEN;

/**
 * @returns {{index, price}|null} - null when there is no bar left to fill on,
 * which happens to any signal on the final candle of the range.
 */
export const resolveFill = (model, candles, signalIndex) => {
  if (model === FILL_MODEL.CLOSE) {
    return { index: signalIndex, price: candles[signalIndex].close };
  }

  const fillIndex = signalIndex + 1;
  if (fillIndex >= candles.length) return null;

  return { index: fillIndex, price: candles[fillIndex].open };
};

export const isKnownFillModel = (model) => FILL_MODELS.includes(model);
