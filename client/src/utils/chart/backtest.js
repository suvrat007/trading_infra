import { toChartTime } from './candle.js';

/** Equity points -> a lightweight-charts line series. */
export const toEquitySeries = (points = []) =>
  points.map((point) => ({ time: toChartTime(point.time), value: point.equity }));

/**
 * Drawdown as a negative percentage from the running peak.
 * Derived here rather than sent: it is a pure function of the equity curve.
 */
export const toDrawdownSeries = (points = []) => {
  let peak = points[0]?.equity ?? 0;

  return points.map((point) => {
    if (point.equity > peak) peak = point.equity;
    const fall = peak > 0 ? ((point.equity - peak) / peak) * 100 : 0;
    return { time: toChartTime(point.time), value: fall };
  });
};

/** Backtest trades -> chart markers, one pair per round trip. */
export const toBacktestMarkers = (trades = []) => {
  const markers = [];

  for (const trade of trades) {
    markers.push({ time: toChartTime(Number(trade.openedAt)), side: 'BUY' });
    markers.push({ time: toChartTime(Number(trade.closedAt)), side: 'SELL' });
  }

  // The chart library rejects duplicate or out-of-order timestamps.
  const seen = new Set();
  return markers
    .filter((m) => {
      const key = `${m.time}:${m.side}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.time - b.time);
};
