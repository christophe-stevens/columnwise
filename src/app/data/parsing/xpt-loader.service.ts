import { Injectable } from '@angular/core';
import { Source } from '../models/source.model';
import { TypeInferenceService } from './type-inference.service';
import { BuildOptions, buildSourceTable } from './table-builder';
import { generateId } from '../util/id';
import { parseXpt } from './xpt-parser';

export type XptLoadResult = { ok: true; source: Source } | { ok: false; error: string };

/**
 * Reads SAS transport (.xpt) files entirely client-side via a hand-written TypeScript parser
 * (xpt-parser.ts, ported from SAS's public TS-140 spec) rather than a third-party dependency —
 * no mature, license-safe, browser-ready .xpt library exists. Feeds the same buildSourceTable()
 * model every other loader uses.
 *
 * Like .dta, an .xpt file holds exactly one dataset — no sheet/candidate picker here.
 */
@Injectable({ providedIn: 'root' })
export class XptLoaderService {
  constructor(private readonly typeInference: TypeInferenceService) {}

  async load(file: File, options: BuildOptions = {}): Promise<XptLoadResult> {
    const name = file.name || '';
    const ext = name.slice(name.lastIndexOf('.')).toLowerCase();
    if (ext !== '.xpt') {
      return { ok: false, error: `Unsupported file type (${ext || 'unknown'}). Only .xpt is supported here.` };
    }
    if (file.size === 0) {
      return { ok: false, error: `"${name}" is empty.` };
    }

    let parsed: ReturnType<typeof parseXpt>;
    try {
      parsed = parseXpt(await file.arrayBuffer());
    } catch (e) {
      return { ok: false, error: `Could not read "${name}" as a SAS transport file: ${(e as Error).message}` };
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
