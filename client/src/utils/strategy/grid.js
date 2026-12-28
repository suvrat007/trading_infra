/** "25, 30, 35" -> [25, 30, 35], or null if any entry is not a number. */
export const parseValues = (text) => {
  const parts = text.split(',').map((part) => part.trim()).filter(Boolean);
  const values = [...new Set(parts.map(Number))];

  return values.length > 0 && values.every(Number.isFinite) ? values : null;
};

/** The current value with a step either side: a starting point, not advice. */
export const suggestValues = (value) => {
  const step = Math.max(1, Math.round(Math.abs(value) / 6));
  return [value - step, value, value + step].join(', ');
};
