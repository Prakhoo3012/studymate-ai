/** Convert a `YYYY-MM-DD` string to a UTC midnight Date (null stays null). */
export function parseDateOnly(value) {
  if (value === undefined || value === null) return value;
  return new Date(`${value}T00:00:00.000Z`);
}

/** Format a stored Date back to `YYYY-MM-DD`. */
export function formatDateOnly(value) {
  return value ? value.toISOString().slice(0, 10) : null;
}
