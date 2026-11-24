import { describe, expect, it } from 'vitest';
import { matchSourceToRef } from './reattach-match';
import { Table } from '../models/table.model';
import { SourceRef } from '../models/source.model';

function table(columns: { name: string; type: 'numeric' | 'string' | 'date' | 'boolean' }[], rowCount: number): Table {
  return {
    columns: columns.map((c) => ({ ...c, confidence: 100, empty: false })),
    rows: Array.from({ length: rowCount }, () => columns.map(() => ({ raw: '', value: null })))
  };
}

function ref(columns: { name: string; type: 'numeric' | 'string' | 'date' | 'boolean' }[], rowCount: number): SourceRef {
  return { id: 'ref1', name: 'people', expectedRowCount: rowCount, expectedColumnCount: columns.length, expectedColumns: columns };
}

describe('matchSourceToRef', () => {
  it('matches identical columns in the same order', () => {
    const t = table([{ name: 'id', type: 'numeric' }, { name: 'name', type: 'string' }], 3);
    const r = ref([{ name: 'id', type: 'numeric' }, { name: 'name', type: 'string' }], 3);
    const result = matchSourceToRef(t, r);
    expect(result.ok).toBe(true);
    expect(result.columns.every((c) => c.status === 'matched')).toBe(true);
  });

  it('matches columns by name even when reordered or differently-cased/spaced', () => {
    const t = table([{ name: ' Name ', type: 'string' }, { name: 'ID', type: 'numeric' }], 2);
    const r = ref([{ name: 'id', type: 'numeric' }, { name: 'name', type: 'string' }], 2);
    const result = matchSourceToRef(t, r);
    expect(result.ok).toBe(true);
  });

  it('reports a missing column when the file lacks an expected one', () => {
    const t = table([{ name: 'id', type: 'numeric' }], 2);
    const r = ref([{ name: 'id', type: 'numeric' }, { name: 'name', type: 'string' }], 2);
    const result = matchSourceToRef(t, r);
    expect(result.ok).toBe(false);
    expect(result.columns.find((c) => c.name === 'name')?.status).toBe('missing');
  });

  it('reports a type mismatch for a same-named column with a different type, and fails overall', () => {
    const t = table([{ name: 'id', type: 'string' }], 2);
    const r = ref([{ name: 'id', type: 'numeric' }], 2);
    const result = matchSourceToRef(t, r);
    expect(result.ok).toBe(false);
    expect(result.columns[0]).toEqual({ name: 'id', status: 'typeMismatch', expectedType: 'numeric', actualType: 'string' });
  });

  it('reports an extra column present in the file but not in the spec', () => {
    const t = table([{ name: 'id', type: 'numeric' }, { name: 'extra', type: 'string' }], 2);
    const r = ref([{ name: 'id', type: 'numeric' }], 2);
    const result = matchSourceToRef(t, r);
    expect(result.ok).toBe(false);
    expect(result.columns.find((c) => c.name === 'extra')?.status).toBe('extra');
  });

  it('fails on a row count mismatch even when every column matches', () => {
    const t = table([{ name: 'id', type: 'numeric' }], 3);
    const r = ref([{ name: 'id', type: 'numeric' }], 5);
    const result = matchSourceToRef(t, r);
    expect(result.ok).toBe(false);
    expect(result.rowCountMatches).toBe(false);
    expect(result.columns.every((c) => c.status === 'matched')).toBe(true);
  });
});
