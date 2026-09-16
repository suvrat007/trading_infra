import { toChartTime } from './candle.js';

/**
 * Strictly ascending, one point per timestamp — setData THROWS otherwise, and an
 * uncaught throw here unmounts the page. Later wins: it is the settled value.
 */
const ascending = (points) => {
  const byTime = new Map();
  for (const point of points) byTime.set(point.time, point);
  return [...byTime.values()].sort((a, b) => a.time - b.time);
};

/** Equity points -> a lightweight-charts line series. */
export const toEquitySeries = (points = []) =>
  ascending(points.map((point) => ({ time: toChartTime(point.time), value: point.equity })));

/**
 * Drawdown as a negative percentage from the running peak.
 * Derived here rather than sent: it is a pure function of the equity curve.
 */
export const toDrawdownSeries = (points = []) => {
  let peak = points[0]?.equity ?? 0;

  return ascending(points.map((point) => {
    if (point.equity > peak) peak = point.equity;
    const fall = peak > 0 ? ((point.equity - peak) / peak) * 100 : 0;
    return { time: toChartTime(point.time), value: fall };
  }));
};

export const toPriceSeries = (candles = []) =>
  ascending(candles.map((candle) => ({
    time: toChartTime(candle.time),
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close,
  })));

/** Nearest value in a sorted array. */
const nearest = (sorted, target) => {
  if (sorted.length === 0) return null;

  let lo = 0;
  let hi = sorted.length - 1;

  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < target) lo = mid + 1;
    else hi = mid;
  }

  const after = sorted[lo];
  const before = lo > 0 ? sorted[lo - 1] : after;
  return Math.abs(after - target) < Math.abs(target - before) ? after : before;
};

/**
 * Trades -> entry and exit markers, coloured by whether the trade won.
 *
 * Times are SNAPPED to the candle series: the payload is downsampled for
 * transport, so a trade's exact bar may not be in it, and a marker on a
 * timestamp the series does not contain is silently dropped by the chart.
 */
export const toTradeMarkers = (trades = [], candles = []) => {
  const times = candles.map((candle) => toChartTime(candle.time)).sort((a, b) => a - b);
  if (times.length === 0) return [];

  const markers = [];

  for (const trade of trades) {
    const won = Number(trade.pnl) >= 0;

    markers.push({
      time: nearest(times, toChartTime(Number(trade.openedAt))),
      position: 'belowBar',
      shape: 'arrowUp',
      color: '#5b8def',
      text: 'B',
    });

    markers.push({
      time: nearest(times, toChartTime(Number(trade.closedAt))),
      position: 'aboveBar',
      shape: 'arrowDown',
      color: won ? '#26a15e' : '#e0413e',
      text: won ? `+${Math.round(Number(trade.pnl))}` : `${Math.round(Number(trade.pnl))}`,
    });
  }

  // The chart rejects unsorted or duplicate timestamps.
  const seen = new Set();

  return markers
    .filter((marker) => {
      if (marker.time === null) return false;
      const key = `${marker.time}:${marker.shape}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.time - b.time);
};
