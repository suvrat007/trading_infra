import { BacktestPanel } from '../components/BacktestPanel.jsx';

/** Run a saved strategy over stored history and read the result. */
export const BacktestPage = ({ strategies, timeframes }) => (
  <div className="page page--wide">
    {strategies.length === 0 && (
      <p className="page__empty">
        No saved strategies yet. Build one on the <a href="#/trade">Screener</a> page first.
      </p>
    )}
    <BacktestPanel strategies={strategies} timeframes={timeframes} />
  </div>
);
