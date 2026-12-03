import { Injectable } from '@angular/core';
import { Source } from '../models/source.model';
import { TypeInferenceService } from './type-inference.service';
import { BuildOptions, buildSourceTable } from './table-builder';
import { generateId } from '../util/id';
import { DatasetCandidate, MultiSourceLoadResult } from './dataset-candidate';
import { detectTables, sliceRegion } from './table-detector';

export type XlsxSheetOption = DatasetCandidate;
export type XlsxLoadResult = MultiSourceLoadResult;

/**
 * Reads .xlsx/.xlsm/.xls workbooks entirely client-side via SheetJS, feeding the exact same
 * buildSourceTable() model CSV/TSV use — xlsx is just another loader, not a parallel data
 * model. SheetJS itself is loaded via a dynamic import (not a top-level one) so it never
 * lands in the eagerly-loaded app shell — only a user who actually opens an .xlsx file
 * pays for it.
 */
@Injectable({ providedIn: 'root' })
export class XlsxLoaderService {
  constructor(private readonly typeInference: TypeInferenceService) {}

  async readWorkbook(file: File, options: BuildOptions = {}): Promise<XlsxLoadResult> {
    const name = file.name || '';
    const ext = name.slice(name.lastIndexOf('.')).toLowerCase();
    if (ext !== '.xlsx' && ext !== '.xls' && ext !== '.xlsm') {
      return { ok: false, error: `Unsupported file type (${ext || 'unknown'}). Only .xlsx, .xlsm and .xls are supported here.` };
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

    // One sheet can hold more than one table (side by side, stacked with a blank row
    // between, or a tiny real table lost inside a sheet whose reported used-range sprawls
    // well past the actual data) — detectTables() finds each one; a sheet with exactly one
    // behaves exactly as it always did (the whole used area, treated as one table).
    const perSheetRegions = workbook.SheetNames.map((sheetName) => {
      const sheet = workbook.Sheets[sheetName];
      // raw:false formats every cell (numbers, dates) to its displayed text, so xlsx cells
      // become plain strings just like a CSV field — the same coercion path in
      // TypeInferenceService then re-derives the typed value from that text either way.
      const rawRows: unknown[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false });
      const grid: string[][] = rawRows.map((row) => row.map((cell) => (cell === undefined || cell === null ? '' : String(cell))));
      return { sheetName, grid, regions: detectTables(grid) };
    });

    const totalCandidates = perSheetRegions.reduce((sum, s) => sum + s.regions.length, 0);
    if (!totalCandidates) {
      return { ok: false, error: `"${name}" has no table-shaped data (looking for at least 10 non-empty cells spanning 2+ rows and 2+ columns).` };
    }
    const multi = totalCandidates > 1;

    const candidates: DatasetCandidate[] = perSheetRegions.flatMap(({ sheetName, grid, regions }) => {
      const multiTableInSheet = regions.length > 1;
      return regions.map((region, i) => {
        const label = multiTableInSheet ? `${sheetName} (Table ${i + 1})` : sheetName;
        return {
          name: label,
          buildSource: (): Source => {
            const { header, dataRows } = sliceRegion(grid, region);
            const built = buildSourceTable(header, dataRows, typeInference, options);

            return {
              id: generateId(),
              name: multi ? `${name}: ${label}` : name,
              addedAt: new Date().toISOString(),
              delimiter: ',',
              table: built.table,
              origin: built.origin,
              quarantine: built.quarantine.rows.length ? built.quarantine : undefined,
              fileMeta: { sizeBytes: file.size, lastModified: file.lastModified }
            };
          }
        };
      });
    });

    return { ok: true, candidates };
  }
}
