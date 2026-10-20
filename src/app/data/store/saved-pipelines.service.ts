import { Injectable } from '@angular/core';
import { Pipeline } from '../models/pipeline.model';
import { XmlSerializerService } from '../xml/xml-serializer.service';
import { XmlParserService } from '../xml/xml-parser.service';

export interface SavedPipelineSummary {
  id: string;
  name: string;
  savedAt: string;
}

interface StoredEntry extends SavedPipelineSummary {
  xml: string;
}

const STORAGE_KEY = 'columnwise.savedPipelines';

/**
 * localStorage-backed, structure-only (reuses the same XML spec format as file export/
 * import — no source *data* is persisted). Per-browser and lost on cache clear — an
 * accepted v1 limitation, consistent with "no backend."
 */
@Injectable({ providedIn: 'root' })
export class SavedPipelinesService {
  constructor(
    private readonly serializer: XmlSerializerService,
    private readonly parser: XmlParserService
  ) {}

  list(): SavedPipelineSummary[] {
    return this.readAll()
      .map(({ id, name, savedAt }) => ({ id, name, savedAt }))
      .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  }

  async save(pipeline: Pipeline): Promise<void> {
    const xml = await this.serializer.serialize(pipeline);
    const entries = this.readAll();
    const existingIdx = entries.findIndex((e) => e.id === pipeline.id);
    const entry: StoredEntry = { id: pipeline.id, name: pipeline.meta.name, savedAt: new Date().toISOString(), xml };
    if (existingIdx === -1) entries.push(entry);
    else entries[existingIdx] = entry;
    this.writeAll(entries);
  }

  /** Returns null if the id is unknown or the stored XML fails to parse (shouldn't happen — we wrote it). */
  load(id: string): Pipeline | null {
    const entry = this.readAll().find((e) => e.id === id);
    if (!entry) return null;
    try {
      return this.parser.parse(entry.xml);
    } catch {
      return null;
    }
  }

  /**
   * Must re-serialize, not just relabel the summary — the name also lives inside the stored
   * XML's <meta name="..."> attribute, which is what load() actually reads back. Patching
   * only the outer summary would rename the list entry while load() kept returning the old
   * name from the stale XML.
   */
  async rename(id: string, name: string): Promise<void> {
    const entries = this.readAll();
    const entry = entries.find((e) => e.id === id);
    if (!entry) return;

    const pipeline = this.parser.parse(entry.xml);
    pipeline.meta.name = name;
    entry.xml = await this.serializer.serialize(pipeline);
    entry.name = name;
    this.writeAll(entries);
  }

  remove(id: string): void {
    this.writeAll(this.readAll().filter((e) => e.id !== id));
  }

  private readAll(): StoredEntry[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as StoredEntry[]) : [];
    } catch {
      return [];
    }
  }

  private writeAll(entries: StoredEntry[]): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
    } catch {
      // Private browsing / storage quota — save silently degrades to a no-op for this session.
    }
  }
}
