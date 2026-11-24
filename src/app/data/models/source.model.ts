import { ColumnType } from './column.model';
import { Table } from './table.model';

export type Delimiter = ',' | '\t' | ';' | '|';

export interface Source {
  id: string;
  name: string;
  addedAt: string;
  delimiter: Delimiter;
  table: Table;
  /** Rows dropped at load time because they broke a confidently-typed column (see
   *  TypeInferenceService.rowMatchesColumns); absent/empty when nothing was quarantined. */
  quarantine?: Table;
  fileMeta: {
    sizeBytes: number;
    lastModified: number;
  };
}

export interface SourceRefColumn {
  name: string;
  type: ColumnType;
  /** Mirrors ColumnInfo's own optional fields — carried through the exported spec so a
   *  reloaded pipeline can match a reattached file's columns more robustly than bare
   *  name+type (see reattach-match.ts), and so a human reading the XML can see what each
   *  column looked like without the original data. */
  label?: string;
  unit?: string;
  decimalSeparator?: string;
  thousandsSeparator?: string;
  localeDetected?: boolean;
  confidence?: number;
  empty?: boolean;
}

/** The declared shape of a source as recorded in an exported pipeline spec — no row data. */
export interface SourceRef {
  id: string;
  name: string;
  expectedRowCount: number;
  expectedColumnCount: number;
  expectedColumns: SourceRefColumn[];
}

export function toSourceRef(source: Source): SourceRef {
  return {
    id: source.id,
    name: source.name,
    expectedRowCount: source.table.rows.length,
    expectedColumnCount: source.table.columns.length,
    expectedColumns: source.table.columns.map((c) => ({
      name: c.name,
      type: c.type,
      ...(c.label ? { label: c.label } : {}),
      ...(c.unit ? { unit: c.unit } : {}),
      ...(c.decimalSeparator ? { decimalSeparator: c.decimalSeparator } : {}),
      ...(c.thousandsSeparator ? { thousandsSeparator: c.thousandsSeparator } : {}),
      ...(c.localeDetected !== undefined ? { localeDetected: c.localeDetected } : {}),
      ...(c.confidence !== null && c.confidence !== undefined ? { confidence: c.confidence } : {}),
      ...(c.empty ? { empty: c.empty } : {})
    }))
  };
}
