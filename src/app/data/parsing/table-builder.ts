import { Table } from '../models/table.model';
import { TypeInferenceService, columnFormat } from './type-inference.service';

export interface SourceTableResult {
  table: Table;
  /** Rows pulled out because they broke a column confident enough to matter (>=90% match —
   *  see TypeInferenceService.rowMatchesColumns). Empty when nothing was quarantined. */
  quarantine: Table;
}

/**
 * Shared "header + raw rows -> typed Table" construction, used by every loader (CSV/TSV,
 * xlsx sheets, and any future format) so they all feed the exact same internal model —
 * keeps this portable to a future server-side engine regardless of source format.
 */
export function buildSourceTable(header: string[], dataRows: string[][], typeInference: TypeInferenceService): SourceTableResult {
  const columns = typeInference.inferColumnTypes(header, dataRows);

  const cleanRows: string[][] = [];
  const quarantinedRows: string[][] = [];
  for (const row of dataRows) {
    (typeInference.rowMatchesColumns(row, columns) ? cleanRows : quarantinedRows).push(row);
  }

  const toCells = (rows: string[][]) =>
    rows.map((row) =>
      columns.map((col, i) => {
        const raw = row[i] ?? '';
        return { raw, value: typeInference.coerceValue(raw, col.type, columnFormat(col)) };
      })
    );

  return {
    table: { columns, rows: toCells(cleanRows) },
    quarantine: { columns, rows: toCells(quarantinedRows) }
  };
}
