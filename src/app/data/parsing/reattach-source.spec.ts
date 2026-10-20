import { describe, expect, it } from 'vitest';
import { reattachSource } from './reattach-source';
import { Source, SourceRef } from '../models/source.model';

function fakeLoadedSource(id: string): Source {
  return {
    id,
    name: 'orders.csv',
    addedAt: '2026-07-28T00:00:00.000Z',
    delimiter: ',',
    fileMeta: { sizeBytes: 10, lastModified: 0 },
    table: { columns: [], rows: [] }
  };
}

describe('reattachSource', () => {
  it("re-stamps the loaded file's id to match the SourceRef's original id", () => {
    // FileLoaderService always assigns a fresh random id — reattachSource must overwrite it
    // with the id the imported pipeline's steps actually reference.
    const loaded = fakeLoadedSource('freshly-generated-id-999');
    const ref: SourceRef = { id: 'original-src-id', name: 'orders.csv', expectedRowCount: 0, expectedColumnCount: 0, expectedColumns: [] };

    const result = reattachSource(loaded, ref);

    expect(result.id).toBe('original-src-id');
    expect(result.id).not.toBe(loaded.id);
  });

  it('preserves every other field from the loaded file unchanged', () => {
    const loaded = fakeLoadedSource('x');
    const ref: SourceRef = { id: 'y', name: 'orders.csv', expectedRowCount: 0, expectedColumnCount: 0, expectedColumns: [] };
    const result = reattachSource(loaded, ref);
    expect(result.name).toBe(loaded.name);
    expect(result.table).toBe(loaded.table);
    expect(result.delimiter).toBe(loaded.delimiter);
  });
});
