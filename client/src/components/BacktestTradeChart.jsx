import { memo, useEffect, useRef } from 'react';
import { CandlestickSeries, createChart, createSeriesMarkers } from 'lightweight-charts';
import { BACKTEST_PRICE_CHART_OPTIONS, CANDLESTICK_OPTIONS } from '../constants/chart.js';
import { toPriceSeries, toTradeMarkers } from '../utils/chart/backtest.js';

/** Price over the backtested range, with an arrow at every entry and exit. */
const BacktestTradeChartImpl = ({ candles = [], trades = [] }) => {
  const containerRef = useRef(null);
  const chartRef = useRef(null);
  const seriesRef = useRef(null);
  const markersRef = useRef(null);

  useEffect(() => {
    const chart = createChart(containerRef.current, BACKTEST_PRICE_CHART_OPTIONS);
    const series = chart.addSeries(CandlestickSeries, CANDLESTICK_OPTIONS);

    chartRef.current = chart;
    seriesRef.current = series;
    markersRef.current = createSeriesMarkers(series, []);

    return () => {
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
      markersRef.current = null;
    };
  }, []);

  useEffect(() => {
    const bars = toPriceSeries(candles);
    seriesRef.current?.setData(bars);

    // Markers are set AFTER the data: they are snapped to times in this series,
    // and setting them first leaves them pointing at bars that do not exist yet.
    markersRef.current?.setMarkers(toTradeMarkers(trades, candles));

    if (bars.length > 0) chartRef.current?.timeScale().fitContent();
  }, [candles, trades]);

  return <div ref={containerRef} className="bt__chart" />;
};

export const BacktestTradeChart = memo(BacktestTradeChartImpl);
