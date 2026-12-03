import { ColumnType } from '../models/column.model';
import { Source } from '../models/source.model';
import { BuildOptions, buildSourceTable } from './table-builder';
import { TypeInferenceService, columnFormat } from './type-inference.service';
import { ColumnKind, columnKind, columnStats } from '../util/column-kind';

export interface SetAsideReason {
  column: string;
  /** "Column 'age': 'unknown' and '45y' are not numbers." */
  sentence: string;
  rowCount: number;
}

export interface LoadSummary {
  /** "8 columns: 4 numbers, 1 date, 3 text." */
  columnsLine: string;
  /** "4 rows (3.3%) don't match their column type." or "Every row matches its column type." */
  rowsLine: string;
  setAside: number;
  reasons: SetAsideReason[];
}

const TYPE_WORDS: Record<Exclude<ColumnType, 'string'>, string> = { numeric: 'numbers', date: 'dates', boolean: 'yes/no values' };
const KIND_WORDS: Record<ColumnKind, [string, string]> = {
  number: ['number', 'numbers'],
  date: ['date', 'dates'],
  text: ['text', 'text'],
  category: ['category', 'categories']
};

function quoteList(values: string[]): string {
  const q = values.map((v) => `'${v}'`);
  return q.length === 1 ? q[0] : `${q.slice(0, -1).join(', ')} and ${q[q.length - 1]}`;
}

export function formatPercent(part: number, total: number): string {
  if (!total || !part) return '0%';
  const p = (part / total) * 100;
  return p < 0.1 ? '<0.1%' : `${p < 10 ? p.toFixed(1) : Math.round(p)}%`;
}

/** The load summary for the profile / clean / harmonise workflow, with reasons drawn from
 *  real values in the file. */
export function summariseLoad(source: Source, typeInference: TypeInferenceService): LoadSummary {
  const { table } = source;
  const quarantine = source.quarantine ?? { columns: table.columns, rows: [] };
  const kinds = table.columns.map((col, i) => (source.categoryColumns?.includes(col.name) ? 'category' : columnKind(col, columnStats(table, i))));
  const counts = new Map<ColumnKind, number>();
  for (const k of kinds) counts.set(k, (counts.get(k) ?? 0) + 1);
  const parts = (['number', 'date', 'category', 'text'] as ColumnKind[])
    .filter((k) => counts.get(k))
    .map((k) => `${counts.get(k)} ${KIND_WORDS[k][counts.get(k) === 1 ? 0 : 1]}`);
  const n = table.columns.length;
  const columnsLine = `${n} column${n === 1 ? '' : 's'}: ${parts.join(', ')}.`;

  const setAside = quarantine.rows.length;
  const total = table.rows.length + setAside;
  const rowsLine = setAside
    ? `${setAside.toLocaleString('en-GB')} row${setAside === 1 ? '' : 's'} (${formatPercent(setAside, total)}) don’t match their column type.`
    : 'Every row matches its column type.';

  const reasons: SetAsideReason[] = [];
  quarantine.columns.forEach((col, i) => {
    if (col.type === 'string') return;
    const examples = new Set<string>();
    let rowCount = 0;
    for (const row of quarantine.rows) {
      const raw = row[i]?.raw.trim() ?? '';
      if (raw === '' || typeInference.valueMatchesType(raw, col.type, columnFormat(col))) continue;
      rowCount++;
      if (examples.size < 3) examples.add(raw);
    }
    if (!rowCount) return;
    const ex = [...examples];
    reasons.push({
      column: col.name,
      sentence: `Column '${col.name}': ${quoteList(ex)} ${ex.length === 1 ? 'is not a' : 'are not'} ${ex.length === 1 ? TYPE_WORDS[col.type].replace(/s$/, '').replace(/^yes\/no value$/, 'yes/no value') : TYPE_WORDS[col.type]}.`,
      rowCount
    });
  });

  return { columnsLine, rowsLine, setAside, reasons };
}

/** Rebuilds a source's table from the rows as read, with the current settings. Labels from
 *  the file are carried over by column name. */
export function retypeSource(source: Source, options: BuildOptions, typeInference: TypeInferenceService): Source {
  if (!source.origin) return source;
  const built = buildSourceTable(source.origin.header, source.origin.rows, typeInference, { ...options, overrides: source.typeOverrides ?? {} });
  const labels = new Map(source.table.columns.filter((c) => c.label).map((c) => [c.name, c.label!]));
  for (const col of [...built.table.columns]) {
    const label = labels.get(col.name);
    if (label) col.label = label;
  }
  return { ...source, table: built.table, quarantine: built.quarantine.rows.length ? built.quarantine : undefined };
}

/** One click: every column that set rows aside is treated as text, so those rows come back
 *  with their values exactly as written. */
export function restoreSetAside(source: Source, options: BuildOptions, typeInference: TypeInferenceService): Source {
  const failing = summariseLoad(source, typeInference).reasons.map((r) => r.column);
  if (!failing.length) return source;
  const typeOverrides = { ...(source.typeOverrides ?? {}) };
  for (const name of failing) typeOverrides[name] = 'string';
  return retypeSource({ ...source, typeOverrides }, options, typeInference);
}
