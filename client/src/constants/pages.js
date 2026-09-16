/** The three views. `id` is the hash route, so it appears in the URL. */
export const PAGES = Object.freeze([
  { id: 'trade', label: 'Screener', hint: 'Chart, indicators and the live strategy' },
  { id: 'backtest', label: 'Backtest', hint: 'Run a strategy over stored history' },
  { id: 'account', label: 'Account', hint: 'Balance, positions and trade history' },
]);

export const PAGE_IDS = Object.freeze(PAGES.map((p) => p.id));

export const DEFAULT_PAGE = 'trade';
