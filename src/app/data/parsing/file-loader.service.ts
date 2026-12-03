import { Injectable } from '@angular/core';
import { Source } from '../models/source.model';
import { detectDelimiter } from './delimiter-detector';
import { CsvParserService } from './csv-parser.service';
import { TypeInferenceService } from './type-inference.service';
import { BuildOptions, buildSourceTable } from './table-builder';
import { generateId } from '../util/id';
import { decodeTextBuffer } from './encoding-detector';

export type FileLoadResult = { ok: true; source: Source } | { ok: false; error: string };

/**
 * Reads a File entirely client-side and turns it into a Source: detect encoding and
 * delimiter, parse, infer column types. No network call is made here or anywhere downstream
 * of it — same guarantee the landing page demonstrates.
 *
 * Bytes are decoded via decodeTextBuffer() rather than the simpler `file.text()` — that
 * always assumes UTF-8 and silently replaces anything that isn't with U+FFFD, which is wrong
 * for the very common case of a CSV exported from Excel/Windows in windows-1252.
 *
 * This service only validates the file in isolation (extension, emptiness).
 */
@Injectable({ providedIn: 'root' })
export class FileLoaderService {
  constructor(
    private readonly csvParser: CsvParserService,
    private readonly typeInference: TypeInferenceService
  ) {}

  async load(file: File, options: BuildOptions = {}): Promise<FileLoadResult> {
    const name = file.name || '';
    const ext = name.slice(name.lastIndexOf('.')).toLowerCase();
    if (ext !== '.csv' && ext !== '.tsv') {
      return { ok: false, error: `Unsupported file type (${ext || 'unknown'}). Only .csv and .tsv are supported.` };
    }
    if (file.size === 0) {
      return { ok: false, error: `"${name}" is empty.` };
    }

    let text: string;
    try {
      text = decodeTextBuffer(await file.arrayBuffer()).text;
    } catch {
      return { ok: false, error: `Could not read "${name}". It may be in an unsupported encoding.` };
    }

    const delimiter = detectDelimiter(text);
    const rows = this.csvParser.parse(text, delimiter);
    if (!rows.length) {
      return { ok: false, error: `No rows could be parsed from "${name}".` };
    }

    const header = rows[0];
    const dataRows = rows.slice(1);
    const built = buildSourceTable(header, dataRows, this.typeInference, options);

    const source: Source = {
      id: generateId(),
      name,
      addedAt: new Date().toISOString(),
      delimiter,
      table: built.table,
      origin: built.origin,
      quarantine: built.quarantine.rows.length ? built.quarantine : undefined,
      fileMeta: { sizeBytes: file.size, lastModified: file.lastModified }
    };

    return { ok: true, source };
  }
}
