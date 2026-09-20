export const MS_PER_SECOND = 1_000;

// lightweight-charts theming. Kept here so the chart component stays logic-only.
export const CHART_OPTIONS = {
  layout: {
    background: { color: '#0e1116' },
    textColor: '#a9b1ba',
    attributionLogo: false,

    // The default separator is a light navy that reads as a bright white rule
    // on this background. Matched to the grid so an empty pane is invisible.
    panes: {
      enableResize: true,
      separatorColor: '#1b212b',
      separatorHoverColor: 'rgba(169, 177, 186, 0.25)',
    },
  },
  grid: {
    vertLines: { color: '#1b212b' },
    horzLines: { color: '#1b212b' },
  },
  rightPriceScale: { borderColor: '#2a323d' },
  timeScale: {
    borderColor: '#2a323d',
    timeVisible: true,
    secondsVisible: false,
  },
  crosshair: { mode: 0 }, // 0 = Normal: crosshair follows the pointer freely
  autoSize: true,
};

export const CANDLESTICK_OPTIONS = {
  upColor: '#26a15e',
  downColor: '#e0413e',
  borderUpColor: '#26a15e',
  borderDownColor: '#e0413e',
  wickUpColor: '#26a15e',
  wickDownColor: '#e0413e',
};

/**
 * Pane sizing, as stretch factors rather than pixels.
 *
 * setHeight() clamps to a 30px minimum and converts to a stretch factor using
 * the pane's CURRENT pixel height - which is garbage before the container has
 * been measured, so the panes came back oversized on the first real layout.
 * Stretch factors are proportional and resolution-independent.
 */
export const PANE_STRETCH = {
  price: 3,
  panel: 1,
  collapsed: 0.0001, // not 0: kept nominal so the pane still exists to restore
};

// Price formatting: BTCUSDT trades with 2 decimals of practical significance.
export const PRICE_FORMAT = {
  type: 'price',
  precision: 2,
  minMove: 0.01,
};

// ---------------------------------------------------------------------------
// PnL chart - same palette, no crosshair labels, its own compact axis
// ---------------------------------------------------------------------------

export const PNL_CHART_OPTIONS = {
  layout: {
    background: { color: '#0e1116' },
    textColor: '#a9b1ba',
    attributionLogo: false,
  },
  grid: {
    vertLines: { visible: false },
    horzLines: { color: '#1b212b' },
  },
  rightPriceScale: { borderColor: '#2a323d' },
  timeScale: { borderColor: '#2a323d', timeVisible: true, secondsVisible: false },
  crosshair: { mode: 0 },
  autoSize: true,
};

export const PNL_SERIES_OPTIONS = {
  lineColor: '#45a0e0',
  topColor: 'rgba(69, 160, 224, 0.28)',
  bottomColor: 'rgba(69, 160, 224, 0.02)',
  lineWidth: 2,
  priceLineVisible: false,
  priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
};

// ---------------------------------------------------------------------------
// Signal markers
// ---------------------------------------------------------------------------

export const MARKER_STYLE = {
  BUY: { position: 'belowBar', color: '#26a15e', shape: 'arrowUp', text: 'B' },
  SELL: { position: 'aboveBar', color: '#e0413e', shape: 'arrowDown', text: 'S' },
};

/** Backtest equity chart: strategy vs buy-and-hold, with drawdown beneath. */
/** Price over the backtested range. Sized by its container, not a fixed height. */
export const BACKTEST_PRICE_CHART_OPTIONS = {
  autoSize: true,
  layout: { background: { color: 'transparent' }, textColor: '#8b94a7', attributionLogo: false },
  grid: { vertLines: { visible: false }, horzLines: { color: '#1b2029' } },
  rightPriceScale: { borderColor: '#252b38' },
  timeScale: { borderColor: '#252b38', timeVisible: true },
  crosshair: { mode: 0 },
};

export const BACKTEST_CHART_OPTIONS = {
  layout: { background: { color: 'transparent' }, textColor: '#8b94a7', attributionLogo: false },
  grid: { vertLines: { visible: false }, horzLines: { color: '#1b2029' } },
  rightPriceScale: { borderColor: '#252b38' },
  timeScale: { borderColor: '#252b38', timeVisible: false },
  crosshair: { mode: 0 },
  autoSize: true,
};

export const EQUITY_SERIES_OPTIONS = {
  lineColor: '#f0b429',
  topColor: 'rgba(240,180,41,0.22)',
  bottomColor: 'rgba(240,180,41,0.01)',
  lineWidth: 2,
  priceLineVisible: false,
};

export const BENCHMARK_SERIES_OPTIONS = {
  color: '#5b6577',
  lineWidth: 1,
  lineStyle: 2,
  priceLineVisible: false,
  lastValueVisible: false,
};

export const DRAWDOWN_SERIES_OPTIONS = {
  lineColor: '#e0413e',
  topColor: 'rgba(224,65,62,0.02)',
  bottomColor: 'rgba(224,65,62,0.25)',
  lineWidth: 1,
  priceLineVisible: false,
  lastValueVisible: false,
};
