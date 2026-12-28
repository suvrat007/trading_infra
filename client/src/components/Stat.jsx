/** One labelled number. `tone` is 'up' or 'down'. */
export const Stat = ({ label, value, tone }) => (
  <div className="stat">
    <span className="stat__label">{label}</span>
    <span className={`stat__value${tone ? ` stat__value--${tone}` : ''}`}>{value}</span>
  </div>
);
