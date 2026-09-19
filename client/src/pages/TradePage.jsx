import { forwardRef, useState } from 'react';
import { CandleChart } from '../components/CandleChart.jsx';
import { ChartLegend } from '../components/ChartLegend.jsx';
import { HoldingsBar } from '../components/HoldingsBar.jsx';
import { IndicatorToggles } from '../components/IndicatorToggles.jsx';
import { SideTabs } from '../components/SideTabs.jsx';
import { StrategyBuilder } from '../components/StrategyBuilder.jsx';
import { TradeTicket } from '../components/TradeTicket.jsx';
import { DEFAULT_SIDE_TAB, SIDE_TABS } from '../constants/sidebar.js';

/**
 * Screener and paper trader: the chart, its indicators, and the rule builder.
 *
 * The chart ref is owned by App, because the live stream pushes into it and
 * that stream must not restart when you switch pages. Start/stop controls live
 * on the Account page; only what is running shows here, in the header.
 */
export const TradePage = forwardRef(function TradePage({
  history, loading, error, refetch,
  visibility, onToggleIndicator, indicatorValues,
  indicators, timeframes, timeframe, onStrategiesChanged,
  account, lastPrice, symbol,
}, chartRef) {
  // Both stay mounted; hiding rather than unmounting keeps a half-written
  // strategy draft alive when you flip over to place an order.
  const [tab, setTab] = useState(DEFAULT_SIDE_TAB);

  return (
    <>
      <IndicatorToggles visibility={visibility} onToggle={onToggleIndicator} />
      <HoldingsBar account={account} symbol={symbol} />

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
          <SideTabs tabs={SIDE_TABS} active={tab} onSelect={setTab} />

          <div className="sidepanel__body" hidden={tab !== 'builder'}>
            <StrategyBuilder
              indicators={indicators}
              timeframes={timeframes}
              timeframe={timeframe}
              onChanged={onStrategiesChanged}
            />
          </div>

          <div className="sidepanel__body" hidden={tab !== 'ticket'}>
            <TradeTicket account={account} lastPrice={lastPrice} symbol={symbol} />
          </div>
        </aside>
      </div>
    </>
  );
});
