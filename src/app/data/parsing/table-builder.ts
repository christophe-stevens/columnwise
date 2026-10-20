import { Table } from '../models/table.model';
import { TypeInferenceService } from './type-inference.service';

/**
 * Shared "header + raw rows -> typed Table" construction, used by every loader (CSV/TSV,
 * xlsx sheets, and any future format) so they all feed the exact same internal model —
 * keeps this portable to a future server-side engine regardless of source format.
 */
export function buildSourceTable(header: string[], dataRows: string[][], typeInference: TypeInferenceService): Table {
  const columns = typeInference.inferColumnTypes(header, dataRows);
  return {
    columns,
    rows: dataRows.map((row) =>
      columns.map((col, i) => {
        const raw = row[i] ?? '';
        return { raw, value: typeInference.coerceValue(raw, col.type) };
      })
    )
  };
}
