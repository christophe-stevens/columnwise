import { Injectable } from '@angular/core';
import { Table } from '../models/table.model';
import { RenameStep } from '../models/step.model';

export interface RenameResult {
  output: Table;
  renamedCount: number;
}

/** Column renaming only: cells and row order are untouched, so it can never lose a row. */
@Injectable({ providedIn: 'root' })
export class RenameService {
  execute(table: Table, step: RenameStep): RenameResult {
    const map = new Map<string, string>();
    for (const { from, to } of step.renames) {
      const target = to.trim();
      if (from && target && target !== from) map.set(from, target);
    }

    let renamedCount = 0;
    const columns = table.columns.map((col) => {
      const to = map.get(col.name);
      if (!to) return col;
      renamedCount++;
      return { ...col, name: to };
    });

    const seen = new Set<string>();
    for (const col of columns) {
      if (seen.has(col.name)) throw new Error(`Two columns would both be called "${col.name}". Choose different names.`);
      seen.add(col.name);
    }

    return { output: { columns, rows: table.rows }, renamedCount };
  }
}

/** "Patient ID (years)" -> "patient_id_years": lower case, ASCII letters/digits/underscores,
 *  no leading digit. Used by the "Harmonise column names" template. */
export function toSnakeCase(name: string): string {
  let s = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!s) s = 'column';
  if (/^[0-9]/.test(s)) s = 'v_' + s;
  return s;
}

/** Snake-case renames for every column, de-duplicated with _2, _3... so the step never fails
 *  on a clash. Columns already in snake case produce no pair. */
export function harmonisedRenames(names: string[]): { from: string; to: string }[] {
  const used = new Set<string>();
  const out: { from: string; to: string }[] = [];
  for (const name of names) {
    const base = toSnakeCase(name);
    let candidate = base;
    for (let n = 2; used.has(candidate); n++) candidate = `${base}_${n}`;
    used.add(candidate);
    if (candidate !== name) out.push({ from: name, to: candidate });
  }
  return out;
}
