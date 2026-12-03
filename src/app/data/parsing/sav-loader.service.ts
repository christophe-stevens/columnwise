import { Injectable } from '@angular/core';
import { Source } from '../models/source.model';
import { TypeInferenceService } from './type-inference.service';
import { BuildOptions, buildSourceTable } from './table-builder';
import { generateId } from '../util/id';
import { parseSav } from './sav-parser';

export type SavLoadResult = { ok: true; source: Source } | { ok: false; error: string };

const SAV_EXTENSIONS = new Set(['.sav', '.zsav']);

/**
 * Reads SPSS .sav and .zsav files entirely client-side via a hand-written TypeScript parser
 * (sav-parser.ts, ported from the record layout PSPP documents) rather than a third-party
 * dependency — no mature, license-safe, browser-ready .sav library exists. Feeds the same
 * buildSourceTable() model every other loader uses.
 *
 * Like .dta/.xpt, a .sav file holds exactly one dataset — no sheet/candidate picker here.
 */
@Injectable({ providedIn: 'root' })
export class SavLoaderService {
  constructor(private readonly typeInference: TypeInferenceService) {}

  async load(file: File, options: BuildOptions = {}): Promise<SavLoadResult> {
    const name = file.name || '';
    const ext = name.slice(name.lastIndexOf('.')).toLowerCase();
    if (!SAV_EXTENSIONS.has(ext)) {
      return { ok: false, error: `Unsupported file type (${ext || 'unknown'}). Only .sav and .zsav are supported here.` };
    }
    if (file.size === 0) {
      return { ok: false, error: `"${name}" is empty.` };
    }

    let parsed: ReturnType<typeof parseSav>;
    try {
      parsed = parseSav(await file.arrayBuffer());
    } catch (e) {
      return { ok: false, error: `Could not read "${name}" as an SPSS file: ${(e as Error).message}` };
    }

    if (!parsed.header.length) {
      return { ok: false, error: `"${name}" has no variables.` };
    }

    const built = buildSourceTable(parsed.header, parsed.rows, this.typeInference, options);
    for (const col of built.table.columns) {
      const label = parsed.labels[col.name];
      if (label) col.label = label;
    }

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
