import { AccountPanel } from '../components/AccountPanel.jsx';
import { PnlChart } from '../components/PnlChart.jsx';
import { TradeBlotter } from '../components/TradeBlotter.jsx';

/** Live paper-trading account: balance, open positions, realised PnL, history. */
export const AccountPage = ({ account, trades }) => (
  <div className="dashboard">
    <main className="dashboard__main">
      <PnlChart trades={trades} />
      <TradeBlotter trades={trades} />
    </main>

    <aside className="dashboard__side">
      <AccountPanel account={account} />
    </aside>
  </div>
);
