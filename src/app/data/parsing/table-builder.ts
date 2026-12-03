import { Table } from '../models/table.model';
import { ColumnInfo, ColumnType } from '../models/column.model';
import { SourceOrigin } from '../models/source.model';
import { TypeInferenceService, columnFormat } from './type-inference.service';

export interface BuildOptions {
  /** Automatic type detection. Off: every value is kept exactly as in the file, as text,
   *  and no row is ever set aside. On: types are inferred and rows that break a confidently
   *  typed column are set aside (the profile / clean / harmonise workflow). Default on, so
   *  callers that don't say keep the historical behaviour. */
  autoType?: boolean;
  /** Per-column types chosen by the user (by column name); they win over inference. */
  overrides?: Record<string, ColumnType>;
}

export interface SourceTableResult {
  table: Table;
  /** Rows set aside because they broke a confidently typed column. Always empty with
   *  autoType off. */
  quarantine: Table;
  /** The header and rows exactly as read, in file order, so the source can be re-typed later
   *  (toggle, a type badge change, restoring set-aside rows) without reading the file again. */
  origin: SourceOrigin;
}

/**
 * Shared "header + raw rows -> Table" construction used by every loader (CSV/TSV, Excel,
 * SPSS, SAS transport, Stata, R), so they all feed the exact same internal model.
 */
export function buildSourceTable(
  header: string[],
  dataRows: string[][],
  typeInference: TypeInferenceService,
  options: BuildOptions = {}
): SourceTableResult {
  const autoType = options.autoType ?? true;
  const overrides = options.overrides ?? {};
  const origin: SourceOrigin = { header, rows: dataRows };

  const inferred: ColumnInfo[] = autoType
    ? typeInference.inferColumnTypes(header, dataRows)
    : header.map((name, i) => ({ name, type: 'string', confidence: null, empty: dataRows.every((r) => (r[i] ?? '').trim() === '') }));

  const columns: ColumnInfo[] = inferred.map((col) => {
    const forced = overrides[col.name];
    if (!forced || forced === col.type) return col;
    // A user-chosen type: drop inferred numeric-format details unless it's still numeric.
    if (forced === 'numeric') return { ...col, type: forced, confidence: null };
    const { name, label, empty } = col;
    return { name, empty, type: forced, confidence: null, ...(label ? { label } : {}) };
  });

  if (!autoType && !Object.keys(overrides).length) {
    // Lossless: value is the raw text, untouched. Nothing to validate, nothing set aside.
    return {
      // Blank cells are missing (null) as everywhere else; every other value is the raw text.
      table: { columns, rows: dataRows.map((row) => columns.map((_, i) => ({ raw: row[i] ?? '', value: typeInference.coerceValue(row[i] ?? '', 'string') }))) },
      quarantine: { columns, rows: [] },
      origin
    };
  }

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
    quarantine: { columns, rows: toCells(quarantinedRows) },
    origin
  };
}
