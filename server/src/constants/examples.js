/**
 * The three hardcoded strategies, expressed as rule documents.
 *
 * Seeded on first boot so the builder is never empty: someone opening it can
 * load a working strategy, see how the conditions are put together, and edit it
 * rather than starting from a blank form.
 *
 * These are the SAME logic as EMAStrategy, RSIStrategy and MACDStrategy — the
 * Phase 6 parity test asserts the EMA one produces identical signals.
 */
export const EXAMPLE_STRATEGIES = Object.freeze([
  {
    name: 'EMA 9/21 Crossover',
    description: 'The classic trend follower. Buy the golden cross, sell the death cross.',
    timeframe: '1h',
    entry: { cross: 'above', left: { indicator: 'ema9' }, right: { indicator: 'ema21' } },
    exit: { cross: 'below', left: { indicator: 'ema9' }, right: { indicator: 'ema21' } },
  },
  {
    name: 'RSI 14 Mean Reversion',
    description: 'Buy when oversold, sell when overbought. Thresholds are params, so walk-forward can tune them.',
    timeframe: '1h',
    params: { oversold: 30, overbought: 70 },
    entry: { compare: '<', left: { indicator: 'rsi14' }, right: { param: 'oversold' } },
    exit: { compare: '>', left: { indicator: 'rsi14' }, right: { param: 'overbought' } },
  },
  {
    name: 'MACD Signal Crossover',
    description: 'Buy when MACD crosses above its signal line, sell on the reverse.',
    timeframe: '1h',
    entry: { cross: 'above', left: { indicator: 'macd' }, right: { indicator: 'macdSignal' } },
    exit: { cross: 'below', left: { indicator: 'macd' }, right: { indicator: 'macdSignal' } },
  },
  {
    name: 'EMA cross, not overbought',
    description: 'Two conditions combined — shows how "all must be true" works.',
    timeframe: '1h',
    params: { overbought: 70 },
    entry: {
      all: [
        { cross: 'above', left: { indicator: 'ema9' }, right: { indicator: 'ema21' } },
        { compare: '<', left: { indicator: 'rsi14' }, right: { param: 'overbought' } },
      ],
    },
    exit: {
      any: [
        { cross: 'below', left: { indicator: 'ema9' }, right: { indicator: 'ema21' } },
        { compare: '>', left: { indicator: 'rsi14' }, right: { const: 80 } },
      ],
    },
  },
]);

/** Seeding is skipped entirely once the user has saved anything of their own. */
export const SEED_EXAMPLES = process.env.SEED_EXAMPLES !== 'false';
