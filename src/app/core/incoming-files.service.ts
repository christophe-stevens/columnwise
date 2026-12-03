import { Injectable, signal } from '@angular/core';

export interface IncomingFiles {
  files: File[];
  /** True for the "try with example data" files: tracked as example_data_used, not file_loaded. */
  example: boolean;
}

/**
 * Files that arrive from outside the file manager's own drop zone: a landing-page drop
 * handed over through IndexedDB, or a task's example files. FileManager consumes them through
 * exactly the same loading path as a manual drop, then calls clear().
 */
@Injectable({ providedIn: 'root' })
export class IncomingFilesService {
  readonly pending = signal<IncomingFiles | null>(null);

  push(files: File[], example: boolean): void {
    if (files.length) this.pending.set({ files, example });
  }

  clear(): void {
    this.pending.set(null);
  }
}

/** Fetches example files shipped with the app (public/sample-data/), as relative URLs so they
 *  resolve under /app/ in production and / under ng serve. Throws on any failure. */
export async function fetchExampleFiles(names: string[]): Promise<File[]> {
  return Promise.all(
    names.map(async (name) => {
      const res = await fetch(`sample-data/${name}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return new File([await res.blob()], name);
    })
  );
}
