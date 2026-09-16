import { forwardRef } from 'react';
import { CandleChart } from '../components/CandleChart.jsx';
import { ChartLegend } from '../components/ChartLegend.jsx';
import { IndicatorToggles } from '../components/IndicatorToggles.jsx';
import { StrategyBuilder } from '../components/StrategyBuilder.jsx';
import { StrategyControls } from '../components/StrategyControls.jsx';

/**
 * Screener and paper trader: the chart, its indicators, and whatever is trading.
 *
 * The chart ref is owned by App, because the live stream pushes into it and
 * that stream must not restart when you switch pages.
 */
export const TradePage = forwardRef(function TradePage({
  history, loading, error, refetch,
  visibility, onToggleIndicator, indicatorValues,
  strategy, timeframes, timeframe, onStrategiesChanged,
}, chartRef) {
  return (
    <>
      <IndicatorToggles visibility={visibility} onToggle={onToggleIndicator} />

      <div className="dashboard">
        <main className="dashboard__main">
          <div className="chart-wrapper">
            <CandleChart ref={chartRef} />
            <ChartLegend values={indicatorValues} visibility={visibility} />

            {loading && !history && <div className="overlay">Loading candles…</div>}
            {error && (
              <div className="overlay overlay--error">
                <p>{error}</p>
                <button type="button" onClick={refetch}>Retry</button>
              </div>
            )}
          </div>
        </main>

        <aside className="dashboard__side">
          <StrategyControls
            status={strategy.status}
            error={strategy.error}
            busy={strategy.busy}
            onStart={strategy.start}
            onStop={strategy.stop}
          />
          <StrategyBuilder
            indicators={strategy.status?.computedIndicators ?? []}
            timeframes={timeframes}
            timeframe={timeframe}
            onChanged={onStrategiesChanged}
          />
        </aside>
      </div>
    </>
  );
});
