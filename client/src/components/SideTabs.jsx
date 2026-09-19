/** Same control as the page nav — deliberately the same class, not a copy. */
export const SideTabs = ({ tabs, active, onSelect }) => (
  <nav className="sidetabs" aria-label="Sidebar tools">
    {tabs.map((tab) => (
      <button
        key={tab.id}
        type="button"
        className={`pagenav__tab${tab.id === active ? ' pagenav__tab--on' : ''}`}
        aria-current={tab.id === active ? 'true' : undefined}
        onClick={() => onSelect(tab.id)}
      >
        {tab.label}
      </button>
    ))}
  </nav>
);
