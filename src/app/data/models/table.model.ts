import { Cell, ColumnInfo } from './column.model';

export interface Table {
  columns: ColumnInfo[];
  /** Each row is aligned to `columns` by index: rows[i][j] belongs to columns[j]. */
  rows: Cell[][];
}
