import { describe, expect, it } from 'vitest';
import { SelectColumnsService } from './select-columns.service';
import { Table } from '../models/table.model';
import { SelectColumnsStep } from '../models/step.model';

function sampleTable(): Table {
  return {
    columns: [
      { name: 'id', type: 'numeric', confidence: 100, empty: false },
      { name: 'name', type: 'string', confidence: 100, empty: false },
      { name: 'age', type: 'numeric', confidence: 100, empty: false }
    ],
    rows: [
      [{ raw: '1', value: 1 }, { raw: 'Ada', value: 'Ada' }, { raw: '30', value: 30 }],
      [{ raw: '2', value: 2 }, { raw: 'Grace', value: 'Grace' }, { raw: '40', value: 40 }]
    ]
  };
}

function step(overrides: Partial<SelectColumnsStep>): SelectColumnsStep {
  return { id: 's1', type: 'selectColumns', input: { kind: 'source', sourceId: 'x' }, mode: 'drop', columns: [], ...overrides };
}

describe('SelectColumnsService', () => {
  const service = new SelectColumnsService();

  it('drop mode removes the listed columns and keeps the rest in original order', () => {
    const result = service.execute(sampleTable(), step({ mode: 'drop', columns: ['name'] }));
    expect(result.columns.map((c) => c.name)).toEqual(['id', 'age']);
    expect(result.rows[0].map((c) => c.value)).toEqual([1, 30]);
  });

  it('keep mode preserves original column order even when columns is supplied out of order', () => {
    const result = service.execute(sampleTable(), step({ mode: 'keep', columns: ['age', 'id'] }));
    expect(result.columns.map((c) => c.name)).toEqual(['id', 'age']);
    expect(result.rows[1].map((c) => c.value)).toEqual([2, 40]);
  });

  it('dropping every column leaves a zero-column table with the same row count', () => {
    const result = service.execute(sampleTable(), step({ mode: 'drop', columns: ['id', 'name', 'age'] }));
    expect(result.columns).toEqual([]);
    expect(result.rows.length).toBe(2);
    expect(result.rows[0]).toEqual([]);
  });

  it('keeping nothing produces a zero-width table', () => {
    const result = service.execute(sampleTable(), step({ mode: 'keep', columns: [] }));
    expect(result.columns).toEqual([]);
    expect(result.rows[0]).toEqual([]);
  });
});
