/**
 * Applies broker plans in the only safe order: save, then commit to memory.
 *
 * Orders run one at a time. Two plans made against the same cash would both be
 * affordable alone and overdrawn together.
 *
 * After a failed save the database may still have taken it (a connection lost
 * during COMMIT looks the same), so the books are reloaded before the next order.
 *
 * @param {object} deps
 * @param {(result: object) => Promise<void>} deps.persist
 * @param {() => Promise<void>} deps.reload  rebuild the broker from the database
 */
export const createExecutor = ({ persist, reload }) => {
  let tail = Promise.resolve();
  let suspect = false;

  const run = async (makePlan) => {
    if (suspect) {
      await reload();
      suspect = false;
    }

    const { result, commit } = makePlan();
    if (!result.accepted) return result;

    try {
      await persist(result);
    } catch (err) {
      suspect = true;
      throw err;
    }

    commit();
    return result;
  };

  return {
    /** `makePlan` is called when its turn comes, so it sees the current book. */
    execute(makePlan) {
      const outcome = tail.then(() => run(makePlan));
      tail = outcome.catch(() => {});
      return outcome;
    },

    /** Resolves once everything queued so far has settled. */
    idle: () => tail,
  };
};
