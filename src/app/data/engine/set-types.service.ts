import { Injectable } from '@angular/core';
import { Table } from '../models/table.model';
import { Cell, ColumnInfo, ColumnType } from '../models/column.model';
import { ColumnTypeSpec, SetTypesStep } from '../models/step.model';
import { TypeInferenceService, columnFormat } from '../parsing/type-inference.service';
import { cellText } from '../util/export-helpers';

export interface TypeMismatch {
  column: string;
  type: ColumnType;
  /** Up to three distinct values that don't fit, exactly as written. */
  examples: string[];
  rowCount: number;
}

export interface SetTypesResult {
  output: Table;
  setAside: Table;
  mismatches: TypeMismatch[];
}

const TYPE_WORDS: Record<Exclude<ColumnType, 'string'>, [string, string]> = {
  numeric: ['a number', 'numbers'],
  date: ['a date', 'dates'],
  boolean: ['a yes/no value', 'yes/no values']
};

/** "Column 'age': 'unknown' and '45y' are not numbers." */
export function mismatchSentence(m: Pick<TypeMismatch, 'column' | 'type' | 'examples'>): string {
  if (m.type === 'string') return '';
  const q = m.examples.map((v) => `'${v}'`);
  const list = q.length === 1 ? q[0] : `${q.slice(0, -1).join(', ')} and ${q[q.length - 1]}`;
  const [one, many] = TYPE_WORDS[m.type];
  return `Column '${m.column}': ${list} ${q.length === 1 ? 'is not ' + one : 'are not ' + many}.`;
}

function specToColumn(col: ColumnInfo, spec: ColumnTypeSpec): ColumnInfo {
  const base: ColumnInfo = { name: col.name, type: spec.type, confidence: null, empty: col.empty, ...(col.label ? { label: col.label } : {}) };
  if (spec.type !== 'numeric') return base;
  return {
    ...base,
    ...(spec.decimalSeparator ? { decimalSeparator: spec.decimalSeparator } : {}),
    ...(spec.thousandsSeparator !== undefined ? { thousandsSeparator: spec.thousandsSeparator } : {}),
    ...(spec.unit ? { unit: spec.unit } : {}),
    localeDetected: true
  };
}

/**
 * The "Set column types" step. Every cell keeps its text as written (raw), so downloads never
 * rewrite values; the typed value is what filters, formulas and summaries use downstream.
 */
@Injectable({ providedIn: 'root' })
export class SetTypesService {
  constructor(private readonly typeInference: TypeInferenceService = new TypeInferenceService()) {}

  execute(table: Table, step: SetTypesStep): SetTypesResult {
    const specs = new Map(step.columns.map((c) => [c.name, c]));
    const columns = table.columns.map((col) => {
      const spec = specs.get(col.name);
      return spec ? specToColumn(col, spec) : col;
    });
    const checked = columns
      .map((col, i) => ({ col, i }))
      .filter(({ col }) => specs.has(col.name) && col.type !== 'string');

    const kept: Cell[][] = [];
    const setAside: Cell[][] = [];
    const found = new Map<number, TypeMismatch>();

    for (const row of table.rows) {
      let fits = true;
      for (const { col, i } of checked) {
        const text = cellText(row[i]).trim();
        if (text === '' || this.typeInference.valueMatchesType(text, col.type, columnFormat(col))) continue;
        fits = false;
        const m = found.get(i) ?? { column: col.name, type: col.type, examples: [], rowCount: 0 };
        m.rowCount++;
        if (m.examples.length < 3 && !m.examples.includes(text)) m.examples.push(text);
        found.set(i, m);
      }
      const cells = row.map((cell, i) => {
        const col = columns[i];
        if (!specs.has(col.name)) return cell;
        const raw = cellText(cell);
        return { raw, value: this.typeInference.coerceValue(raw, col.type, columnFormat(col)) };
      });
      (fits ? kept : setAside).push(cells);
    }

    return {
      output: { columns, rows: kept },
      setAside: { columns, rows: setAside },
      mismatches: [...found.entries()].sort((a, b) => a[0] - b[0]).map(([, m]) => m)
    };
  }

  /** "Guess types": the same inference the load-time switch uses, on this step's input. */
  guess(table: Table): ColumnTypeSpec[] {
    const header = table.columns.map((c) => c.name);
    const rows = table.rows.map((row) => row.map((cell) => cellText(cell)));
    return this.typeInference.inferColumnTypes(header, rows).map((info) => ({
      name: info.name,
      type: info.type,
      ...(info.type === 'numeric' && info.decimalSeparator ? { decimalSeparator: info.decimalSeparator } : {}),
      ...(info.type === 'numeric' && info.thousandsSeparator !== undefined ? { thousandsSeparator: info.thousandsSeparator } : {}),
      ...(info.type === 'numeric' && info.unit ? { unit: info.unit } : {})
    }));
  }
}
