import { Injectable } from '@angular/core';
import { Table } from '../models/table.model';
import { SelectColumnsStep } from '../models/step.model';

/**
 * Pure column projection. Walks table.columns in its existing order and filters, so the
 * output's column order is always the original table order — never the order the user
 * happened to check boxes in.
 */
@Injectable({ providedIn: 'root' })
export class SelectColumnsService {
  execute(table: Table, step: SelectColumnsStep): Table {
    const listed = new Set(step.columns);
    const keepIndexes = table.columns
      .map((_, i) => i)
      .filter((i) => listed.has(table.columns[i].name) === (step.mode === 'keep'));

    return {
      columns: keepIndexes.map((i) => table.columns[i]),
      rows: table.rows.map((row) => keepIndexes.map((i) => row[i]))
    };
  }
}
