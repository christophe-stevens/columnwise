import { describe, expect, it } from 'vitest';
import { DedupeService } from './dedupe.service';
import { Table } from '../models/table.model';
import { DedupeStep } from '../models/step.model';

function cell(raw: string) {
  return { raw, value: raw === '' ? null : raw };
}

function table(rows: string[][]): Table {
  return {
    columns: ['id', 'email', 'phone', 'city'].map((name) => ({ name, type: 'string' as const, confidence: 100, empty: false })),
    rows: rows.map((r) => r.map(cell))
  };
}

function step(overrides: Partial<DedupeStep>): DedupeStep {
  return {
    id: 's1',
    type: 'dedupe',
    input: { kind: 'source', sourceId: 'x' },
    compareMode: 'allColumns',
    columns: [],
    keep: 'first',
    ...overrides
  };
}

const raws = (t: Table) => t.rows.map((r) => r.map((c) => c.raw));

describe('DedupeService', () => {
  const service = new DedupeService();

  it('allColumns removes exact duplicate rows, keeping the first occurrence in place', () => {
    const input = table([
      ['1', 'a@x', '555', 'Leeds'],
      ['2', 'b@x', '', 'York'],
      ['1', 'a@x', '555', 'Leeds'],
      ['1', 'a@x', '555', 'Leeds']
    ]);
    const result = service.execute(input, step({}));
    expect(raws(result.output)).toEqual([
      ['1', 'a@x', '555', 'Leeds'],
      ['2', 'b@x', '', 'York']
    ]);
    expect(result.removed.rows.length).toBe(2);
    expect(result.duplicateGroupCount).toBe(1);
  });

  it('compares raw text exactly (case and whitespace count)', () => {
    const input = table([
      ['1', 'a@x', '', ''],
      ['1', 'A@x', '', ''],
      ['1', 'a@x ', '', '']
    ]);
    expect(service.execute(input, step({})).output.rows.length).toBe(3);
  });

  it('onlyThese compares just the listed columns', () => {
    const input = table([
      ['1', 'a@x', '555', 'Leeds'],
      ['1', 'other@x', '', 'York'],
      ['2', 'a@x', '', '']
    ]);
    const result = service.execute(input, step({ compareMode: 'onlyThese', columns: ['id'] }));
    expect(raws(result.output).map((r) => r[0])).toEqual(['1', '2']);
    expect(raws(result.removed)).toEqual([['1', 'other@x', '', 'York']]);
  });

  it('allExcept ignores the listed columns when comparing', () => {
    const input = table([
      ['1', 'a@x', '555', 'Leeds'],
      ['2', 'a@x', '555', 'Leeds'],
      ['3', 'a@x', '556', 'Leeds']
    ]);
    const result = service.execute(input, step({ compareMode: 'allExcept', columns: ['id'] }));
    expect(raws(result.output).map((r) => r[0])).toEqual(['1', '3']);
  });

  it('mostComplete keeps the row with the most filled non-compared cells, in its own position', () => {
    const input = table([
      ['1', 'a@x', '', ''],
      ['2', 'z@x', '', ''],
      ['1', 'a@x', '555', 'Leeds'],
      ['1', 'a@x', '555', '']
    ]);
    const result = service.execute(input, step({ compareMode: 'onlyThese', columns: ['id', 'email'], keep: 'mostComplete' }));
    expect(raws(result.output)).toEqual([
      ['2', 'z@x', '', ''],
      ['1', 'a@x', '555', 'Leeds']
    ]);
    expect(result.removed.rows.length).toBe(2);
  });

  it('leastComplete keeps the emptiest row', () => {
    const input = table([
      ['1', 'a@x', '555', 'Leeds'],
      ['1', 'b@x', '', ''],
      ['1', 'c@x', '555', '']
    ]);
    const result = service.execute(input, step({ compareMode: 'onlyThese', columns: ['id'], keep: 'leastComplete' }));
    expect(raws(result.output)).toEqual([['1', 'b@x', '', '']]);
  });

  it('breaks completeness ties in favour of the earliest row', () => {
    const input = table([
      ['1', 'a@x', '555', ''],
      ['1', 'b@x', '', 'Leeds']
    ]);
    const most = service.execute(input, step({ compareMode: 'onlyThese', columns: ['id'], keep: 'mostComplete' }));
    const least = service.execute(input, step({ compareMode: 'onlyThese', columns: ['id'], keep: 'leastComplete' }));
    expect(raws(most.output)[0][1]).toBe('a@x');
    expect(raws(least.output)[0][1]).toBe('a@x');
  });

  it('treats whitespace-only cells as empty when counting completeness', () => {
    const input = table([
      ['1', 'a@x', '   ', ' '],
      ['1', 'b@x', '555', '']
    ]);
    const result = service.execute(input, step({ compareMode: 'onlyThese', columns: ['id'], keep: 'mostComplete' }));
    expect(raws(result.output)[0][1]).toBe('b@x');
  });

  it('ignores listed column names that are not in the input', () => {
    const input = table([
      ['1', 'a@x', '', ''],
      ['1', 'b@x', '', '']
    ]);
    const result = service.execute(input, step({ compareMode: 'onlyThese', columns: ['id', 'renamed_away'] }));
    expect(result.output.rows.length).toBe(1);
  });

  it('leaves a table with no duplicates untouched', () => {
    const input = table([
      ['1', 'a@x', '', ''],
      ['2', 'b@x', '', '']
    ]);
    const result = service.execute(input, step({}));
    expect(result.output.rows.length).toBe(2);
    expect(result.removed.rows).toEqual([]);
    expect(result.duplicateGroupCount).toBe(0);
  });
});
