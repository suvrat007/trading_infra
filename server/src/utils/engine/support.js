import { ENGINE_FAST_PERIOD, ENGINE_SLOW_PERIOD } from '../../constants/engine.js';
import { EMAStrategy } from '../../strategies/EMAStrategy.js';

/** The C++ engine runs one strategy: an EMA cross at the periods it was spawned with. */
export const engineSupports = (strategy) =>
  strategy instanceof EMAStrategy
  && strategy.params.fastPeriod === ENGINE_FAST_PERIOD
  && strategy.params.slowPeriod === ENGINE_SLOW_PERIOD;

export const assertEngineSupports = (strategy) => {
  if (engineSupports(strategy)) return;

  throw new TypeError(
    `EXECUTION_MODE=cpp can only trade EMA ${ENGINE_FAST_PERIOD}/${ENGINE_SLOW_PERIOD}, ` +
    `not "${strategy.getName()}". Set EXECUTION_MODE=node to run it.`
  );
};
