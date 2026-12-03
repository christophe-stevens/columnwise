import { ColumnInfo } from '../models/column.model';
import { Table } from '../models/table.model';

/** What the interface calls a column's type. 'category' exists only here, never in the data
 *  model or the pipeline XML: a text column with few distinct values, or a yes/no column. */
export type ColumnKind = 'number' | 'date' | 'text' | 'category';

const CATEGORY_MAX_DISTINCT = 12;

export interface ColumnStats {
  nonMissing: number;
  missing: number;
  distinct: number;
  /** Distinct values with counts, most frequent first; only filled when distinct <= 12. */
  topValues: { value: string; count: number }[];
}

export function cellText(value: unknown): string {
  return value === null || value === undefined ? '' : String(value);
}

export function columnStats(table: Table, colIndex: number): ColumnStats {
  const counts = new Map<string, number>();
  let missing = 0;
  for (const row of table.rows) {
    const text = cellText(row[colIndex]?.value).trim();
    if (text === '') {
      missing++;
      continue;
    }
    counts.set(text, (counts.get(text) ?? 0) + 1);
  }
  const distinct = counts.size;
  const topValues =
    distinct <= CATEGORY_MAX_DISTINCT
      ? [...counts.entries()].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
      : [];
  return { nonMissing: table.rows.length - missing, missing, distinct, topValues };
}

export function columnKind(col: ColumnInfo, stats?: ColumnStats): ColumnKind {
  if (col.type === 'numeric') return 'number';
  if (col.type === 'date') return 'date';
  if (col.type === 'boolean') return 'category';
  // Text that repeats a handful of values ("Female", "Male", "Not recorded") reads as a category.
  if (stats && stats.distinct > 0 && stats.distinct <= CATEGORY_MAX_DISTINCT && stats.nonMissing >= stats.distinct * 2) return 'category';
  return 'text';
}

/** Best guess at an ID column for "Deduplicate by ID": a name like id, patient_id, ID number,
 *  record_no..., preferring the one whose values are most nearly unique. Null if none looks like one. */
export function guessIdColumn(table: Table): string | null {
  const idLike = /(^|[^a-z])(id|identifier|key|code|record|no|number|nr)([^a-z]|$)|(_id|id)$/i;
  let best: { name: string; distinct: number } | null = null;
  table.columns.forEach((col, i) => {
    if (!idLike.test(col.name)) return;
    const { distinct } = columnStats(table, i);
    if (!best || distinct > best.distinct) best = { name: col.name, distinct };
  });
  return (best as { name: string } | null)?.name ?? null;
}
