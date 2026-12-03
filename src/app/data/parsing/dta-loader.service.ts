import { Injectable } from '@angular/core';
import { Source } from '../models/source.model';
import { TypeInferenceService } from './type-inference.service';
import { BuildOptions, buildSourceTable } from './table-builder';
import { generateId } from '../util/id';

export type DtaLoadResult = { ok: true; source: Source } | { ok: false; error: string };

/**
 * Reads Stata .dta files entirely client-side via SheetJS's `dta` codec, feeding the same
 * buildSourceTable() model every other loader uses. Both `dta` and `xlsx` are loaded via a
 * dynamic import so they never land in the eagerly-loaded app shell — only someone who
 * actually drops a .dta file pays for them.
 *
 * Value labels (e.g. "1" -> "Male") and Stata's missing-value sentinels (., .a-.z, at every
 * storage width: byte/int/long/float/double) are both already resolved correctly by the
 * codec itself — labels come through as the labelled text, and missing values come through
 * as a genuinely empty cell, not as the giant sentinel number Stata stores on disk. That's
 * verified against real Stata-written fixtures in the spec, not assumed from the codec's docs.
 *
 * Unlike xlsx, a .dta file holds exactly one dataset — there's no sheet picker here.
 */
@Injectable({ providedIn: 'root' })
export class DtaLoaderService {
  constructor(private readonly typeInference: TypeInferenceService) {}

  async load(file: File, options: BuildOptions = {}): Promise<DtaLoadResult> {
    const name = file.name || '';
    const ext = name.slice(name.lastIndexOf('.')).toLowerCase();
    if (ext !== '.dta') {
      return { ok: false, error: `Unsupported file type (${ext || 'unknown'}). Only .dta is supported here.` };
    }
    if (file.size === 0) {
      return { ok: false, error: `"${name}" is empty.` };
    }

    let XLSX: typeof import('xlsx');
    let DTA: typeof import('dta');
    try {
      [XLSX, DTA] = await Promise.all([import('xlsx'), import('dta')]);
    } catch {
      return { ok: false, error: 'Could not load the Stata (.dta) reader.' };
    }
    DTA.set_utils(XLSX.utils);

    let workbook: ReturnType<typeof DTA.parse>;
    try {
      const buffer = await file.arrayBuffer();
      workbook = DTA.parse(new Uint8Array(buffer));
    } catch {
      return { ok: false, error: `Could not read "${name}" as a Stata file. It may be corrupted or an unsupported .dta version.` };
    }

    const sheetName = workbook.SheetNames[0];
    if (!sheetName) {
      return { ok: false, error: `"${name}" has no data.` };
    }

    const sheet = workbook.Sheets[sheetName];
    // raw:true (unlike the xlsx loader) keeps actual values rather than display text — a
    // resolved value label is already a plain string by this point, and a genuinely missing
    // cell is `undefined`, which the map below turns into '' the same way blank CSV cells are.
    const rawRows: unknown[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true });
    const rows: string[][] = rawRows.map((row) => row.map((cell) => (cell === undefined || cell === null ? '' : String(cell))));
    if (!rows.length) {
      return { ok: false, error: `"${name}" has no data.` };
    }

    const header = rows[0];
    const dataRows = rows.slice(1);
    const built = buildSourceTable(header, dataRows, this.typeInference, options);

    const source: Source = {
      id: generateId(),
      name,
      addedAt: new Date().toISOString(),
      delimiter: ',',
      table: built.table,
      origin: built.origin,
      quarantine: built.quarantine.rows.length ? built.quarantine : undefined,
      fileMeta: { sizeBytes: file.size, lastModified: file.lastModified }
    };

    return { ok: true, source };
  }
}
