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
    const { table } = buildSourceTable(header, rows, typeInference);

    expect(table.columns.map((c) => c.type)).toEqual(['numeric', 'string', 'boolean']);
    expect(table.rows[0].map((c) => c.value)).toEqual([1, 'Ada', true]);
    expect(table.rows[1].map((c) => c.value)).toEqual([2, 'Grace', false]);
  });

  it('preserves raw text alongside the coerced value', () => {
    const { table } = buildSourceTable(['n'], [['  42  ']], typeInference);
    expect(table.rows[0][0].raw).toBe('  42  ');
    expect(table.rows[0][0].value).toBe(42);
  });

  it('handles a row shorter than the header by treating missing cells as empty', () => {
    const { table } = buildSourceTable(['a', 'b'], [['x']], typeInference);
    expect(table.rows[0][1].raw).toBe('');
    expect(table.rows[0][1].value).toBeNull();
  });

  it('quarantines rows that break a confidently-typed column, keeping the rest in the clean table', () => {
    // 9/10 'n' values are numeric (90% - confident), so the one non-numeric row is quarantined.
    const header = ['n'];
    const rows = [['1'], ['2'], ['3'], ['4'], ['5'], ['6'], ['7'], ['8'], ['9'], ['not a number']];
    const { table, quarantine } = buildSourceTable(header, rows, typeInference);

    expect(table.rows.length).toBe(9);
    expect(quarantine.rows.length).toBe(1);
    expect(quarantine.rows[0][0].raw).toBe('not a number');
    expect(quarantine.columns).toEqual(table.columns);
  });

  it('does not quarantine anything when every column is empty or unconfident (falls back to string)', () => {
    const header = ['mixed'];
    const rows = [['10'], ['abc'], ['20'], ['30']];
    const { table, quarantine } = buildSourceTable(header, rows, typeInference);

    expect(table.columns[0].type).toBe('string');
    expect(table.rows.length).toBe(4);
    expect(quarantine.rows.length).toBe(0);
  });
});
