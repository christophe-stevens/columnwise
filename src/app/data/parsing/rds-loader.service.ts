import { Injectable } from '@angular/core';
import { Source } from '../models/source.model';
import { TypeInferenceService } from './type-inference.service';
import { BuildOptions, buildSourceTable } from './table-builder';
import { generateId } from '../util/id';
import { parseRSerialization } from './r-serialization-parser';
import { extractTableCandidates } from './r-dataset-extractor';
import { DatasetCandidate, MultiSourceLoadResult } from './dataset-candidate';

const RDS_EXTENSIONS = new Set(['.rds', '.rdata', '.rda']);

/**
 * Reads R's native serialization files (.rds, and .RData/.rda workspaces) entirely
 * client-side via a hand-written TypeScript parser (r-serialization-parser.ts, ported from
 * R's own public format notes) rather than a third-party dependency or bundling a WASM R
 * runtime — no mature, license-safe, lightweight browser option exists. Feeds the same
 * buildSourceTable() model every other loader uses.
 *
 * Unlike .dta/.xpt/.sav, an R file can hold more than one recognizable table (an .RData
 * workspace's named bindings, or a .rds whose root is itself a plain list of data.frames) —
 * see r-dataset-extractor.ts for the exact root-scanning rule.
 */
@Injectable({ providedIn: 'root' })
export class RdsLoaderService {
  constructor(private readonly typeInference: TypeInferenceService) {}

  async load(file: File, options: BuildOptions = {}): Promise<MultiSourceLoadResult> {
    const name = file.name || '';
    const ext = name.slice(name.lastIndexOf('.')).toLowerCase();
    if (!RDS_EXTENSIONS.has(ext)) {
      return { ok: false, error: `Unsupported file type (${ext || 'unknown'}). Only .rds, .RData and .rda are supported here.` };
    }
    if (file.size === 0) {
      return { ok: false, error: `"${name}" is empty.` };
    }

    let parsed: ReturnType<typeof parseRSerialization>;
    try {
      parsed = parseRSerialization(await file.arrayBuffer());
    } catch (e) {
      return { ok: false, error: `Could not read "${name}" as an R data file: ${(e as Error).message}` };
    }

    const baseName = name.slice(0, name.lastIndexOf('.')) || name;
    let tables: ReturnType<typeof extractTableCandidates>;
    try {
      tables = extractTableCandidates(parsed.object, parsed.encoding, baseName);
    } catch (e) {
      return { ok: false, error: `Could not read "${name}": ${(e as Error).message}` };
    }

    if (!tables.length) {
      return { ok: false, error: `"${name}" has no recognizable data.frame, data.table or matrix at its root.` };
    }

    const typeInference = this.typeInference;
    const multi = tables.length > 1;
    const candidates: DatasetCandidate[] = tables.map((table) => ({
      name: multi ? `${name}: ${table.name}` : name,
      buildSource: (): Source => {
        const built = buildSourceTable(table.header, table.rows, typeInference, options);
        return {
          id: generateId(),
          name: multi ? `${name}: ${table.name}` : name,
          addedAt: new Date().toISOString(),
          delimiter: ',',
          table: built.table,
          origin: built.origin,
          quarantine: built.quarantine.rows.length ? built.quarantine : undefined,
          fileMeta: { sizeBytes: file.size, lastModified: file.lastModified }
        };
      }
    }));

    return { ok: true, candidates };
  }
}
