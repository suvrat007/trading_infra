import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_PAGE, PAGE_IDS } from '../constants/pages.js';

const read = () => {
  const id = window.location.hash.replace(/^#\/?/, '');
  return PAGE_IDS.includes(id) ? id : DEFAULT_PAGE;
};

/**
 * Hash routing, hand-rolled.
 *
 * Three flat views need no router library: the hash survives a reload, the back
 * button works, and there is nothing to configure. Reach for react-router when
 * nested routes or URL params arrive.
 */
export function usePage() {
  const [page, setPage] = useState(read);

  useEffect(() => {
    const onChange = () => setPage(read());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  // Writing the hash fires hashchange, which sets state — one source of truth.
  const go = useCallback((id) => { window.location.hash = `/${id}`; }, []);

  return { page, go };
}
