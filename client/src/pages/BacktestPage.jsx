import { BacktestPanel } from '../components/BacktestPanel.jsx';
import { WalkForwardPanel } from '../components/WalkForwardPanel.jsx';

/** Run a saved strategy over stored history and read the result. */
export const BacktestPage = ({ strategies, timeframes, startingBalance }) => (
  <div className="page page--wide">
    {strategies.length === 0 && (
      <p className="page__empty">
        No saved strategies yet. Build one on the <a href="#/trade">Screener</a> page first.
      </p>
    )}
    <BacktestPanel strategies={strategies} timeframes={timeframes} startingBalance={startingBalance} />
    {strategies.length > 0 && (
      <WalkForwardPanel strategies={strategies} timeframes={timeframes} startingBalance={startingBalance} />
    )}
  </div>
);
