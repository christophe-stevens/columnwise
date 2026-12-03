export interface NumericFormat {
  /** A consistent non-numeric prefix and/or suffix shared by the formatted values (e.g. "£",
   *  "$", "%", "kg") — any symbol/unit, not a curated currency list. */
  prefix: string;
  suffix: string;
  decimalSeparator: string;
  thousandsSeparator: string;
  /** False when the column's own data was ambiguous and the browser's locale was used as a
   *  tiebreaker instead of a separator pattern actually observed in the data. */
  localeDetected: boolean;
}

interface SplitValue {
  prefix: string;
  core: string;
  suffix: string;
}

/** Splits a raw cell into a leading unit (currency symbol, "+"/"-" excluded), the numeric
 *  core (digits, grouping/decimal separators, internal spaces), and a trailing unit ("%",
 *  "kg", ...). Returns null for anything that doesn't contain a plausible numeric core. */
function splitUnit(raw: string): SplitValue | null {
  const trimmed = raw.trim();
  const match = trimmed.match(/^([^\d+-]*)([+-]?[\d.,\s]*\d)([^\d]*)$/);
  if (!match) return null;
  // Letters glued straight onto the digits ("R0001", "S07", "P001") are an identifier, not a
  // number with a unit: reading them as numbers would turn "R0001" into 1. A letter unit
  // separated by a space ("CHF 100") and symbol prefixes ("£12", "US$5") still count.
  if (/^[A-Za-z]+$/.test(match[1])) return null;
  return { prefix: match[1].trim(), core: match[2], suffix: match[3].trim() };
}

/** Finds the browser's own decimal/grouping separators (via Intl, the same mechanism the
 *  browser itself uses to format numbers) — the tiebreaker when a column's own data doesn't
 *  give a clear enough signal to pick a locale from. */
function browserLocaleSeparators(): { decimalSeparator: string; thousandsSeparator: string } {
  try {
    const locale = typeof navigator !== 'undefined' ? navigator.language : undefined;
    const parts = new Intl.NumberFormat(locale, { useGrouping: true }).formatToParts(1234.5);
    const decimalSeparator = parts.find((p) => p.type === 'decimal')?.value ?? '.';
    const thousandsSeparator = parts.find((p) => p.type === 'group')?.value ?? ',';
    return { decimalSeparator, thousandsSeparator };
  } catch {
    return { decimalSeparator: '.', thousandsSeparator: ',' };
  }
}

/** Votes on whether '.' or ',' is this core's decimal separator, or casts no vote when the
 *  value is genuinely ambiguous on its own (e.g. "1,234" could be 1234 or 1.234). A core with
 *  both separators is unambiguous — the rightmost one is always the decimal point. */
function voteDecimalSeparator(core: string): '.' | ',' | null {
  const hasDot = core.includes('.');
  const hasComma = core.includes(',');
  if (hasDot && hasComma) return core.lastIndexOf('.') > core.lastIndexOf(',') ? '.' : ',';

  const sep = hasDot ? '.' : hasComma ? ',' : null;
  if (!sep) return null; // plain integer / space-grouped only - no decimal shown either way

  const groups = core.split(sep);
  const trailingDigits = groups[groups.length - 1].length;
  const looksLikeThousandsGrouping = trailingDigits === 3 && (groups.length > 2 || groups[0].length <= 3);
  if (looksLikeThousandsGrouping) return sep === '.' ? ',' : '.'; // the OTHER char is the decimal (not shown here)
  return sep; // 1-2 or 4+ trailing digits: this separator is the decimal point
}

const CONFIDENT_FORMAT_THRESHOLD = 0.9;

/**
 * Detects a shared unit + locale (decimal/thousands separators) across a column's sample
 * values, strong enough to treat the column as numeric. Returns null when no single
 * unit/format combination covers at least 90% of the non-empty sample.
 */
export function detectNumericFormat(sampleValues: string[]): NumericFormat | null {
  const nonEmpty = sampleValues.map((v) => v.trim()).filter((v) => v !== '');
  if (!nonEmpty.length) return null;

  const splits = nonEmpty.map(splitUnit);
  const unitCounts = new Map<string, number>();
  for (const s of splits) {
    if (!s) continue;
    const key = `${s.prefix}\u0000${s.suffix}`;
    unitCounts.set(key, (unitCounts.get(key) ?? 0) + 1);
  }
  if (!unitCounts.size) return null;

  let bestKey = '';
  let bestCount = 0;
  for (const [key, count] of unitCounts) {
    if (count > bestCount) {
      bestKey = key;
      bestCount = count;
    }
  }
  if (bestCount / nonEmpty.length < CONFIDENT_FORMAT_THRESHOLD) return null;

  const [prefix, suffix] = bestKey.split('\u0000');
  const matchingCores = splits.filter((s) => s && s.prefix === prefix && s.suffix === suffix).map((s) => s!.core);

  let dotVotes = 0;
  let commaVotes = 0;
  for (const core of matchingCores) {
    const vote = voteDecimalSeparator(core);
    if (vote === '.') dotVotes++;
    else if (vote === ',') commaVotes++;
  }

  let decimalSeparator: string;
  let thousandsSeparator: string;
  let localeDetected: boolean;
  if (dotVotes === commaVotes) {
    const browser = browserLocaleSeparators();
    decimalSeparator = browser.decimalSeparator;
    thousandsSeparator = browser.thousandsSeparator;
    localeDetected = false;
  } else {
    decimalSeparator = dotVotes > commaVotes ? '.' : ',';
    thousandsSeparator = decimalSeparator === '.' ? ',' : '.';
    localeDetected = true;
  }

  return { prefix, suffix, decimalSeparator, thousandsSeparator, localeDetected };
}

/** Parses a raw cell against a detected (or assumed) numeric format, stripping its unit and
 *  normalizing locale-specific separators to a plain JS-parseable number. Returns null when
 *  the value doesn't match the format's unit at all. */
export function parseWithNumericFormat(raw: string, format: NumericFormat): number | null {
  const split = splitUnit(raw.trim());
  if (!split) return null;
  // Compared as "whichever side is non-empty" rather than requiring prefix/suffix to match
  // position-for-position — ColumnInfo only persists one `unit` string (not which side it
  // was on), so reload-matching and this detector's own output must agree on this looser
  // comparison for formats recreated from a stored column (see columnFormat() in
  // type-inference.service.ts).
  const formatUnit = format.prefix || format.suffix;
  const valueUnit = split.prefix || split.suffix;
  if (formatUnit !== valueUnit) return null;

  let core = split.core.replace(/\s+/g, '');
  if (format.thousandsSeparator) core = core.split(format.thousandsSeparator).join('');
  if (format.decimalSeparator !== '.') core = core.replace(format.decimalSeparator, '.');

  const n = Number(core);
  return Number.isFinite(n) ? n : null;
}

/** A unit-less "plain decimal point" format — used whenever no shared unit/locale was
 *  detected, so the rest of the app can keep treating columns uniformly. */
export const PLAIN_NUMERIC_FORMAT: NumericFormat = { prefix: '', suffix: '', decimalSeparator: '.', thousandsSeparator: '', localeDetected: true };
