import { pool } from '../../db.js';
import { EXAMPLE_STRATEGIES, SEED_EXAMPLES } from '../../constants/examples.js';
import { LOG_STRATEGY } from '../../constants/logging.js';
import { SQL_COUNT_STRATEGIES, SQL_INSERT_STRATEGY } from '../../constants/sql.js';
import { validateStrategyDocument } from './dsl/validate.js';

/**
 * Seeds the example strategies, once, into an empty table.
 *
 * Only when the table is empty - re-seeding would resurrect examples the user
 * deliberately deleted, and would collide with the unique name index anyway.
 */
export const seedExampleStrategies = async () => {
  if (!SEED_EXAMPLES) return { skipped: true, inserted: 0 };

  const { rows: [{ count }] } = await pool.query(SQL_COUNT_STRATEGIES);
  if (Number(count) > 0) return { skipped: true, inserted: 0 };

  let inserted = 0;

  for (const document of EXAMPLE_STRATEGIES) {
    // These are written by hand in this repo; validating them here means a typo
    // fails loudly at boot rather than when someone clicks Run.
    const { valid, errors } = validateStrategyDocument(document);

    if (!valid) {
      console.error(`${LOG_STRATEGY} example "${document.name}" is invalid: ${errors[0].path} ${errors[0].message}`);
      continue;
    }

    await pool.query(SQL_INSERT_STRATEGY, [document.name, document]);
    inserted += 1;
  }

  console.log(`${LOG_STRATEGY} seeded ${inserted} example strategy document(s)`);
  return { skipped: false, inserted };
};
