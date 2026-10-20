import { Cell, CellValue } from '../models/column.model';
import { ColumnInfo } from '../models/column.model';

/** Converts a table row into the column-name-keyed record the expression evaluator expects. */
export function rowToRecord(columns: ColumnInfo[], row: Cell[]): Record<string, CellValue> {
  const record: Record<string, CellValue> = {};
  columns.forEach((col, i) => {
    record[col.name] = row[i]?.value ?? null;
  });
  return record;
}
