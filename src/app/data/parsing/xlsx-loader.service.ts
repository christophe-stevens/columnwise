import { Injectable } from '@angular/core';
import { Source } from '../models/source.model';
import { TypeInferenceService } from './type-inference.service';
import { buildSourceTable } from './table-builder';
import { generateId } from '../util/id';

export interface XlsxSheetOption {
  name: string;
  /** Lazy — only the sheet the user actually picks gets converted to a Source. */
  buildSource: () => Source;
}

export type XlsxLoadResult = { ok: true; sheets: XlsxSheetOption[] } | { ok: false; error: string };

/**
 * Reads .xlsx/.xls workbooks entirely client-side via SheetJS, feeding the exact same
 * buildSourceTable() model CSV/TSV use — xlsx is just another loader, not a parallel data
 * model. SheetJS itself is loaded via a dynamic import (not a top-level one) so it never
 * lands in the eagerly-loaded app shell — only a user who actually opens an .xlsx file
 * pays for it.
 */
@Injectable({ providedIn: 'root' })
export class XlsxLoaderService {
  constructor(private readonly typeInference: TypeInferenceService) {}

  async readWorkbook(file: File): Promise<XlsxLoadResult> {
    const name = file.name || '';
    const ext = name.slice(name.lastIndexOf('.')).toLowerCase();
    if (ext !== '.xlsx' && ext !== '.xls') {
      return { ok: false, error: `Unsupported file type (${ext || 'unknown'}). Only .xlsx and .xls are supported here.` };
    }
    if (file.size === 0) {
      return { ok: false, error: `"${name}" is empty.` };
    }

    let XLSX: typeof import('xlsx');
    try {
      XLSX = await import('xlsx');
    } catch {
      return { ok: false, error: 'Could not load the Excel reader.' };
    }

    let workbook: ReturnType<typeof XLSX.read>;
    try {
      const buffer = await file.arrayBuffer();
      workbook = XLSX.read(buffer, { type: 'array' });
    } catch {
      return { ok: false, error: `Could not read "${name}" as an Excel workbook. It may be corrupted or password-protected.` };
    }

    if (!workbook.SheetNames.length) {
      return { ok: false, error: `"${name}" has no sheets.` };
    }

    const typeInference = this.typeInference;
    const multiSheet = workbook.SheetNames.length > 1;

    const sheets: XlsxSheetOption[] = workbook.SheetNames.map((sheetName) => ({
      name: sheetName,
      buildSource: (): Source => {
        const sheet = workbook.Sheets[sheetName];
        // raw:false formats every cell (numbers, dates) to its displayed text, so xlsx cells
        // become plain strings just like a CSV field — the same coercion path in
        // TypeInferenceService then re-derives the typed value from that text either way.
        const rawRows: unknown[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false });
        const rows: string[][] = rawRows.map((row) => row.map((cell) => (cell === undefined || cell === null ? '' : String(cell))));

        // Skip leading fully-empty rows (a common pattern: a blank row or two above the
        // real header) rather than assuming row 0 is always the header.
        const firstNonEmptyIdx = rows.findIndex((row) => row.some((cell) => cell !== ''));
        const usableRows = firstNonEmptyIdx === -1 ? [] : rows.slice(firstNonEmptyIdx);
        const header = usableRows[0] ?? [];
        const dataRows = usableRows.slice(1);

        return {
          id: generateId(),
          name: multiSheet ? `${name} — ${sheetName}` : name,
          addedAt: new Date().toISOString(),
          delimiter: ',',
          table: buildSourceTable(header, dataRows, typeInference),
          fileMeta: { sizeBytes: file.size, lastModified: file.lastModified }
        };
      }
    }));

    return { ok: true, sheets };
  }
}
