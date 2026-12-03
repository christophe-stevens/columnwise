import { Table } from '../models/table.model';
import { cellText, columnKind, columnStats } from './column-kind';

export interface CodebookRow {
  variable: string;
  label: string;
  type: string;
  nonMissing: number;
  missing: number;
  distinct: number;
  /** "Female (52); Male (48)" for up to 12 categories, otherwise "14 to 92" for numbers or
   *  "250 different values". For SPSS/Stata/R files the categories are the value labels. */
  values: string;
}

export function buildCodebook(table: Table): CodebookRow[] {
  return table.columns.map((col, i) => {
    const stats = columnStats(table, i);
    const kind = columnKind(col, stats);
    let values: string;
    if (stats.topValues.length) {
      values = stats.topValues.map((v) => `${v.value} (${v.count})`).join('; ');
    } else if (kind === 'number') {
      const nums = table.rows
        .map((r) => cellText(r[i]?.value).trim())
        .filter((t) => t !== '')
        .map(Number)
        .filter((x) => Number.isFinite(x));
      values = nums.length ? `${Math.min(...nums)} to ${Math.max(...nums)}` : '';
    } else {
      values = stats.distinct ? `${stats.distinct.toLocaleString('en-GB')} different values` : '';
    }
    return {
      variable: col.name,
      label: col.label ?? '',
      type: kind,
      nonMissing: stats.nonMissing,
      missing: stats.missing,
      distinct: stats.distinct,
      values
    };
  });
}


/** The codebook as a Table, so it downloads through the same CSV/Excel path as data. */
export function codebookTable(rows: CodebookRow[]): Table {
  const headers = ['variable', 'label', 'type', 'non_missing', 'missing', 'distinct', 'values'];
  return {
    columns: headers.map((name) => ({ name, type: 'string', confidence: null, empty: false })),
    rows: rows.map((r) =>
      [r.variable, r.label, r.type, String(r.nonMissing), String(r.missing), String(r.distinct), r.values].map((v) => ({ raw: v, value: v }))
    )
  };
}
