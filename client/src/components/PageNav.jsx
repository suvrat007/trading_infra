import { memo } from 'react';
import { PAGES } from '../constants/pages.js';

const PageNavImpl = ({ page, onSelect }) => (
  <nav className="pagenav" aria-label="Views">
    {PAGES.map((p) => (
      <button
        key={p.id}
        type="button"
        className={`pagenav__tab${p.id === page ? ' pagenav__tab--on' : ''}`}
        onClick={() => onSelect(p.id)}
        title={p.hint}
        aria-current={p.id === page ? 'page' : undefined}
      >
        {p.label}
      </button>
    ))}
  </nav>
);

export const PageNav = memo(PageNavImpl);
