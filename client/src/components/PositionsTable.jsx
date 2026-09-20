import { useClosePosition } from '../hooks/useClosePosition.js';

const money = (value) => (value === undefined || value === null ? '-' : Number(value).toFixed(2));

const signClass = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n === 0) return '';
  return n > 0 ? ' num--up' : ' num--down';
};

/**
 * Open positions with a one-click close.
 *
 * Owns its own close hook rather than taking a handler: there is only ever one
 * book, so wherever this table appears it acts on the same positions the same
 * way. `compact` drops the symbol and value columns for the 26rem sidebar,
 * where eight columns would only scroll sideways.
 */
export const PositionsTable = ({ positions = [], compact = false }) => {
  const { closing, error, close } = useClosePosition();

  if (positions.length === 0) return <p className="panel__empty">Flat</p>;

  return (
    <>
      <div className="tablewrap">
        <table className="table">
          <thead>
            <tr>
              {!compact && <th>Symbol</th>}
              <th>Side</th><th>Qty</th><th>Entry</th><th>Mark</th>
              {!compact && <th>Value</th>}
              <th>Unreal.</th><th aria-label="Close" />
            </tr>
          </thead>
          <tbody>
            {positions.map((p) => {
              const short = p.side === 'SELL';

              return (
                <tr key={p.id}>
                  {!compact && <td>{p.symbol}</td>}
                  <td>
                    <span className={`holdings__side holdings__side--${short ? 'short' : 'long'}`}>
                      {short ? 'SHORT' : 'LONG'}
                    </span>
                  </td>
                  <td className="num">{p.quantity}</td>
                  <td className="num">{money(p.entryPrice)}</td>
                  <td className="num">{money(p.markPrice)}</td>
                  {!compact && <td className="num">{money(p.marketValue)}</td>}
                  <td className={`num${signClass(p.unrealizedPnl)}`}>{money(p.unrealizedPnl)}</td>
                  <td>
                    {/* Sends the opposite side; the server reads that as a close
                        whichever way the position is held. */}
                    <button
                      type="button"
                      className="btn btn--sm btn--sell"
                      disabled={closing !== null}
                      onClick={() => close(p.id)}
                    >
                      {closing === p.id ? '…' : short ? 'Cover' : 'Close'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {error && <p className="panel__error">{error}</p>}
    </>
  );
};
