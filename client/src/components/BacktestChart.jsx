import { memo, useEffect, useRef } from 'react';
import { AreaSeries, LineSeries, createChart } from 'lightweight-charts';
import { BACKTEST_CHART_OPTIONS, BENCHMARK_SERIES_OPTIONS, DRAWDOWN_SERIES_OPTIONS, EQUITY_SERIES_OPTIONS } from '../constants/chart.js';
import { toDrawdownSeries, toEquitySeries } from '../utils/chart/backtest.js';

/**
 * Equity against buy-and-hold, with drawdown in a second pane.
 * setData rather than update(): a new run replaces the whole curve.
 */
const BacktestChartImpl = ({ equity = [], benchmark = [] }) => {
  const containerRef = useRef(null);
  const chartRef = useRef(null);
  const seriesRef = useRef({});

  useEffect(() => {
    const chart = createChart(containerRef.current, BACKTEST_CHART_OPTIONS);

    seriesRef.current = {
      equity: chart.addSeries(AreaSeries, EQUITY_SERIES_OPTIONS, 0),
      benchmark: chart.addSeries(LineSeries, BENCHMARK_SERIES_OPTIONS, 0),
      drawdown: chart.addSeries(AreaSeries, DRAWDOWN_SERIES_OPTIONS, 1),
    };

    chart.panes()[1]?.setHeight(70);
    chartRef.current = chart;

    return () => { chart.remove(); chartRef.current = null; seriesRef.current = {}; };
  }, []);

  useEffect(() => {
    const points = toEquitySeries(equity);
    seriesRef.current.equity?.setData(points);
    seriesRef.current.benchmark?.setData(toEquitySeries(benchmark));
    seriesRef.current.drawdown?.setData(toDrawdownSeries(equity));

    if (points.length > 0) chartRef.current?.timeScale().fitContent();
  }, [equity, benchmark]);

  return <div ref={containerRef} className="backtest__chart" />;
};

export const BacktestChart = memo(BacktestChartImpl);
