export type ColumnType = 'numeric' | 'date' | 'boolean' | 'string';

export interface ColumnInfo {
  name: string;
  type: ColumnType;
  /** 0-100 confidence in `type`; null when the column had no non-empty sample values. */
  confidence: number | null;
  empty: boolean;
  /** A descriptive variable label from the source file (SAS/SPSS/Stata all carry one
   *  separately from the column name); absent for formats that don't have the concept. */
  label?: string;
  /** A consistent non-numeric unit (currency symbol, "%", "kg", ...) stripped from every
   *  value before parsing; absent when the column has no shared unit. */
  unit?: string;
  /** '.' or ',' — only set for numeric columns; absent means the plain '.' default applied
   *  with no real ambiguity to resolve. */
  decimalSeparator?: string;
  thousandsSeparator?: string;
  /** False when decimalSeparator/thousandsSeparator came from the browser's own locale as a
   *  tiebreaker rather than from a pattern actually observed in the column's data. */
  localeDetected?: boolean;
}

export type CellValue = string | number | boolean | null;

export interface Cell {
  /** The original text as read from the file (or produced by a prior step). */
  raw: string;
  /** `raw` coerced to its column's declared type; null if coercion failed or raw was empty. */
  value: CellValue;
}
