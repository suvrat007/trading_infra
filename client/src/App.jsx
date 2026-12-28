import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConnectionStatus } from './components/ConnectionStatus.jsx';
import { ErrorBoundary } from './components/ErrorBoundary.jsx';
import { PageNav } from './components/PageNav.jsx';
import { StrategyBar } from './components/StrategyBar.jsx';
import { TimeframeSelector } from './components/TimeframeSelector.jsx';
import { AccountPage } from './pages/AccountPage.jsx';
import { BacktestPage } from './pages/BacktestPage.jsx';
import { TradePage } from './pages/TradePage.jsx';
import { DEFAULT_INTERVAL, DEFAULT_SYMBOL } from './constants/api.js';
import { useAccount } from './hooks/useAccount.js';
import { useCandleContinuity } from './hooks/useCandleContinuity.js';
import { useCandleHistory } from './hooks/useCandleHistory.js';
import { useCandleStream } from './hooks/useCandleStream.js';
import { useIndicatorVisibility } from './hooks/useIndicatorVisibility.js';
import { usePage } from './hooks/usePage.js';
import { useSavedStrategies } from './hooks/useSavedStrategies.js';
import { useStrategyControl } from './hooks/useStrategyControl.js';
import { useTimeframes } from './hooks/useTimeframes.js';
import { intervalToMs } from './utils/stream/continuity.js';
import { toTradeMarkers } from './utils/chart/pnl.js';
import { toChartTime } from './utils/chart/candle.js';

/** Series arrays -> the scalar tail of each, matching a live candle's shape. */
const latestOf = (series) => {
  if (!series) return null;

  return Object.fromEntries(
    Object.entries(series).map(([key, values]) => [key, values.at(-1) ?? null])
  );
};

/**
 * Owns the data layer; the pages are presentational.
 *
 * Every hook below stays mounted across page switches on purpose. Moving the
 * stream into the Screener page would tear down the WebSocket and refetch the
 * whole history - 2.6 MB - every time someone looked at their account.
 */
const App = () => {
  const chartRef = useRef(null);
  const [lastPrice, setLastPrice] = useState(null);
  const [indicatorValues, setIndicatorValues] = useState(null);
  const [liveSignals, setLiveSignals] = useState([]);

  const { page, go } = usePage();

  // The server decides which timeframes exist and which is default.
  const { timeframes, selected: interval, select: selectTimeframe } = useTimeframes();

  const { history, error, loading, refetch } = useCandleHistory({
    interval: interval ?? DEFAULT_INTERVAL,
  });
  const { visibility, toggle } = useIndicatorVisibility(chartRef);
  const { account, trades, applyAccountMessage } = useAccount();
  const strategy = useStrategyControl();
  const saved = useSavedStrategies();

  const { accept, syncTo } = useCandleContinuity({
    interval: interval ?? DEFAULT_INTERVAL,
    onGap: useCallback((missing) => {
      console.warn(`[stream] ${missing} candle(s) missing - refetching history`);
      refetch();
    }, [refetch]),
  });

  useEffect(() => {
    if (!history?.candles?.length) return;

    chartRef.current?.setHistory(history.candles, history.indicators);

    const newest = history.candles.at(-1);
    syncTo(newest.open_time);
    setLastPrice(newest.close);
    setIndicatorValues(latestOf(history.indicators));
  }, [history, syncTo]);

  /**
   * Markers come from persisted trades PLUS signals seen this session.
   * Trades survive a reload but only mark filled orders; live signals also show
   * the ones the broker rejected.
   */
  const markers = useMemo(
    () => [...toTradeMarkers(trades, intervalToMs(interval ?? DEFAULT_INTERVAL)), ...liveSignals],
    [trades, liveSignals, interval]
  );

  useEffect(() => { chartRef.current?.setSignals(markers); }, [markers]);

  // Pages stay MOUNTED and are hidden instead of unmounted. The chart holds its
  // data imperatively and a backtest result lives in its panel's state - both
  // would be lost on every page switch. A hidden container measures 0x0, so the
  // chart is told to re-fit when the Screener comes back.
  useEffect(() => {
    if (page === 'trade') chartRef.current?.fit();
  }, [page]);

  const handleCandle = useCallback((candle) => {
    // One socket carries all five timeframes. Anything that is not the one on
    // screen must be dropped HERE, before continuity sees it.
    if (candle.interval !== interval) return;

    const { drawable, order, missing } = accept(candle.open_time);

    if (!drawable) {
      console.warn(`[stream] dropped ${order} candle at ${candle.open_time}`);
      return;
    }
    if (missing > 0) {
      console.warn(`[stream] gap of ${missing} candle(s) before ${candle.open_time}`);
    }

    // The chart only exists on the Screener; price and indicators are tracked
    // regardless, so returning to it shows current values immediately.
    chartRef.current?.appendCandle(candle);
    setLastPrice(candle.close);
    if (candle.indicators) setIndicatorValues(candle.indicators);
  }, [accept, interval]);

  /** Forming bar. Chart and price only - never continuity, never the strategy. */
  const handleTick = useCallback((tick) => {
    if (tick.interval !== interval) return;

    chartRef.current?.updateTick(tick);
    setLastPrice(tick.close);
  }, [interval]);

  const handleSignal = useCallback((signal) => {
    setLiveSignals((current) => [
      ...current,
      { time: toChartTime(signal.open_time), side: signal.signal },
    ]);
  }, []);

  const { status } = useCandleStream({
    onCandle: handleCandle,
    onTick: handleTick,
    onSignal: handleSignal,
    onAccount: applyAccountMessage,
    onReconnect: refetch,
  });

  return (
    <div className="app">
      <header className="header">
        <div className="header__symbol">
          <h1>{DEFAULT_SYMBOL}</h1>
          {page === 'trade' && (
            <TimeframeSelector
              timeframes={timeframes}
              selected={interval}
              onSelect={selectTimeframe}
            />
          )}
        </div>

        <PageNav page={page} onSelect={go} />

        <div className="header__right">
          <StrategyBar status={strategy.status} busy={strategy.busy} onStop={strategy.stop} />
          {lastPrice && <span className="header__price">{Number(lastPrice).toFixed(2)}</span>}
          <ConnectionStatus status={status} />
        </div>
      </header>

      <div className="view" hidden={page !== 'trade'}>
        <ErrorBoundary label="The chart failed to render">
        <TradePage
          ref={chartRef}
          history={history}
          loading={loading}
          error={error}
          refetch={refetch}
          visibility={visibility}
          onToggleIndicator={toggle}
          indicatorValues={indicatorValues}
          indicators={strategy.status?.computedIndicators ?? []}
          timeframes={timeframes}
          timeframe={interval ?? DEFAULT_INTERVAL}
          onStrategiesChanged={saved.refresh}
          account={account}
          lastPrice={lastPrice}
          symbol={DEFAULT_SYMBOL}
        />
        </ErrorBoundary>
      </div>

      <div className="view" hidden={page !== 'backtest'}>
        <ErrorBoundary label="The backtest view failed to render">
          <BacktestPage
            strategies={saved.strategies}
            timeframes={timeframes}
            startingBalance={account?.startingBalance}
          />
        </ErrorBoundary>
      </div>

      <div className="view" hidden={page !== 'account'}>
        <ErrorBoundary label="The account view failed to render">
          <AccountPage account={account} trades={trades} strategy={strategy} />
        </ErrorBoundary>
      </div>
    </div>
  );
};

export default App;
