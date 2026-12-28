/** Label above its input, for the backtest forms. */
export const Field = ({ label, wide, children }) => (
  <label className={`bt__field${wide ? ' bt__field--wide' : ''}`}>
    <span className="bt__label">{label}</span>
    {children}
  </label>
);
