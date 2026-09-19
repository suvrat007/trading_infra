import { TOGGLE_GROUPS } from '../../constants/indicators.js';

/**
 * The initial visibility map: every group OFF.
 *
 * A first-time visitor should see price, not five overlays and two extra panes
 * they did not ask for and cannot explain. The toggles say what is available.
 *
 * Derived from TOGGLE_GROUPS rather than written out, so adding an indicator
 * cannot leave a group missing from the store and silently undefined.
 */
export function defaultVisibility() {
  return Object.fromEntries(TOGGLE_GROUPS.map((group) => [group.id, false]));
}
