/** What is trading right now, in the header. Controls live on the Account page. */
export const StrategyBar = ({ status, busy, onStop }) => {
  if (!status?.running) return <span className="sbar sbar--idle">no strategy running</span>;

  return (
    <span className="sbar">
      <i className="dot dot--live" />
      <span className="sbar__name">{status.strategy?.name ?? 'Strategy'}</span>
      <button type="button" className="sbar__stop" onClick={onStop} disabled={busy}>Stop</button>
    </span>
  );
};
