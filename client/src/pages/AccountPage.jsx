import { AccountPanel } from '../components/AccountPanel.jsx';
import { PnlChart } from '../components/PnlChart.jsx';
import { StrategyControls } from '../components/StrategyControls.jsx';
import { TradeBlotter } from '../components/TradeBlotter.jsx';

/** Live paper-trading account: balance, open positions, realised PnL, history. */
export const AccountPage = ({ account, trades, strategy }) => (
  <div className="dashboard">
    <main className="dashboard__main">
      <PnlChart trades={trades} />
      <TradeBlotter trades={trades} />
    </main>

    <aside className="dashboard__side">
      <AccountPanel account={account} />

      {/* Starting and stopping is an account action - it moves real (paper)
          money. The Screener sidebar is the builder's now. */}
      <StrategyControls
        status={strategy.status}
        error={strategy.error}
        busy={strategy.busy}
        onStart={strategy.start}
        onStop={strategy.stop}
      />
    </aside>
  </div>
);
