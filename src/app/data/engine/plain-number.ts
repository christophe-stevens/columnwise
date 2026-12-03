const PLAIN_NUMBER_RE = /^\s*-?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;

/**
 * A cell counts as a number for arithmetic, comparisons and summaries when it is one, or
 * when its text is plainly one ("45", "-3.5", "1e-3"). With automatic type detection off,
 * columns keep their values as text exactly as in the file; this is what still lets
 * "age > 30", "weight + 1" and "mean of age" work on them. Anything else ("45y", "1,234",
 * "unknown") is not a number here: no guessing about units or locales.
 */
export function asPlainNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && PLAIN_NUMBER_RE.test(value)) return Number(value);
  return null;
}
