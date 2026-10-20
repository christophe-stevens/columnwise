import { describe, expect, it } from 'vitest';
import { buildSourceTable } from './table-builder';
import { TypeInferenceService } from './type-inference.service';

describe('buildSourceTable', () => {
  const typeInference = new TypeInferenceService();

  it('infers column types and coerces cell values, shared by every loader', () => {
    const header = ['id', 'name', 'active'];
    const rows = [
      ['1', 'Ada', 'true'],
      ['2', 'Grace', 'false']
    ];
    const table = buildSourceTable(header, rows, typeInference);

    expect(table.columns.map((c) => c.type)).toEqual(['numeric', 'string', 'boolean']);
    expect(table.rows[0].map((c) => c.value)).toEqual([1, 'Ada', true]);
    expect(table.rows[1].map((c) => c.value)).toEqual([2, 'Grace', false]);
  });

  it('preserves raw text alongside the coerced value', () => {
    const table = buildSourceTable(['n'], [['  42  ']], typeInference);
    expect(table.rows[0][0].raw).toBe('  42  ');
    expect(table.rows[0][0].value).toBe(42);
  });

  it('handles a row shorter than the header by treating missing cells as empty', () => {
    const table = buildSourceTable(['a', 'b'], [['x']], typeInference);
    expect(table.rows[0][1].raw).toBe('');
    expect(table.rows[0][1].value).toBeNull();
  });
});
