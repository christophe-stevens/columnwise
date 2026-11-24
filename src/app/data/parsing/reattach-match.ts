import { ColumnType } from '../models/column.model';
import { SourceRef } from '../models/source.model';
import { Table } from '../models/table.model';

export type ColumnMatchStatus = 'matched' | 'typeMismatch' | 'missing' | 'extra';

export interface ColumnMatchDetail {
  name: string;
  status: ColumnMatchStatus;
  expectedType?: ColumnType;
  actualType?: ColumnType;
}

export interface ReattachMatch {
  ok: boolean;
  rowCountMatches: boolean;
  columnCountMatches: boolean;
  columns: ColumnMatchDetail[];
}

const normalize = (s: string): string => s.trim().toLowerCase();

/**
 * Matches a freshly-loaded table against a pipeline's declared SourceRef — by column name
 * (case/whitespace-insensitive, not positional, so a reattached file with its columns in a
 * different order still matches) plus type, rather than the old "same count, same names in
 * the same positions" check alone. Every expected column is accounted for as matched,
 * type-mismatched, or missing; any column present in the file but not in the spec is
 * reported as extra. Unit/locale differences are informative only — they don't fail a
 * column on their own (the same logical £ column re-exported from a different tool might
 * not carry the exact same detected locale).
 */
export function matchSourceToRef(table: Table, ref: SourceRef): ReattachMatch {
  const actualByName = new Map(table.columns.map((c) => [normalize(c.name), c]));
  const matchedActualNames = new Set<string>();

  const columns: ColumnMatchDetail[] = ref.expectedColumns.map((expected) => {
    const actual = actualByName.get(normalize(expected.name));
    if (!actual) return { name: expected.name, status: 'missing', expectedType: expected.type };
    matchedActualNames.add(normalize(expected.name));
    const matched = actual.type === expected.type;
    return { name: expected.name, status: matched ? 'matched' : 'typeMismatch', expectedType: expected.type, actualType: actual.type };
  });

  for (const col of table.columns) {
    if (!matchedActualNames.has(normalize(col.name))) {
      columns.push({ name: col.name, status: 'extra', actualType: col.type });
    }
  }

  const rowCountMatches = table.rows.length === ref.expectedRowCount;
  const columnCountMatches = table.columns.length === ref.expectedColumnCount;
  const ok = rowCountMatches && columns.every((c) => c.status === 'matched');

  return { ok, rowCountMatches, columnCountMatches, columns };
}
