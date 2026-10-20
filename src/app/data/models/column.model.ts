export type ColumnType = 'numeric' | 'date' | 'boolean' | 'string';

export interface ColumnInfo {
  name: string;
  type: ColumnType;
  /** 0-100 confidence in `type`; null when the column had no non-empty sample values. */
  confidence: number | null;
  empty: boolean;
}

export type CellValue = string | number | boolean | null;

export interface Cell {
  /** The original text as read from the file (or produced by a prior step). */
  raw: string;
  /** `raw` coerced to its column's declared type; null if coercion failed or raw was empty. */
  value: CellValue;
}
