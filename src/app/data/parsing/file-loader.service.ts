import { Injectable } from '@angular/core';
import { Source } from '../models/source.model';
import { detectDelimiter } from './delimiter-detector';
import { CsvParserService } from './csv-parser.service';
import { TypeInferenceService } from './type-inference.service';
import { buildSourceTable } from './table-builder';
import { generateId } from '../util/id';

export type FileLoadResult = { ok: true; source: Source } | { ok: false; error: string };

/**
 * Reads a File entirely client-side via the File API (file.text()) and turns it into a
 * Source: detect delimiter, parse, infer column types. No network call is made here or
 * anywhere downstream of it — same guarantee the landing page demonstrates.
 *
 * This service only validates the file in isolation (extension, emptiness).
 */
@Injectable({ providedIn: 'root' })
export class FileLoaderService {
  constructor(
    private readonly csvParser: CsvParserService,
    private readonly typeInference: TypeInferenceService
  ) {}

  async load(file: File): Promise<FileLoadResult> {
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
      text = await file.text();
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

    const source: Source = {
      id: generateId(),
      name,
      addedAt: new Date().toISOString(),
      delimiter,
      table: buildSourceTable(header, dataRows, this.typeInference),
      fileMeta: { sizeBytes: file.size, lastModified: file.lastModified }
    };

    return { ok: true, source };
  }
}
