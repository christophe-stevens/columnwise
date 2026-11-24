import { describe, expect, it } from 'vitest';
import { TypeInferenceService, columnFormat } from './type-inference.service';

describe('TypeInferenceService.inferColumnTypes', () => {
  const svc = new TypeInferenceService();

  it('infers numeric, string and boolean columns', () => {
    const header = ['id', 'name', 'active'];
    const rows = [
      ['1', 'Smith', 'true'],
      ['2', 'Doe', 'false']
    ];
    const types = svc.inferColumnTypes(header, rows);
    expect(types.map((t) => t.type)).toEqual(['numeric', 'string', 'boolean']);
  });

  it('classifies a bare 4-digit year and a full date both as date (regression: user-reported case)', () => {
    const header = ['id', 'name', 'dob', 'buddy'];
    const rows = [
      ['1', 'chris jerul', '2016', '125'],
      ['2', 'paul teah jhslk', '01/02/1983', '125s']
    ];
    const types = svc.inferColumnTypes(header, rows);
    expect(types[2].type).toBe('date');
  });

  it('reports a confidence below 100 for a mixed-type column that still clears the 90% bar', () => {
    const header = ['val'];
    // 9/10 numeric = 90% - right at the confidence bar, so it stays numeric (not downgraded).
    const rows = [['10'], ['20'], ['30'], ['40'], ['50'], ['60'], ['70'], ['80'], ['90'], ['abc']];
    const types = svc.inferColumnTypes(header, rows);
    expect(types[0].type).toBe('numeric');
    expect(types[0].confidence).toBe(90);
  });

  it('falls back to string when the winning non-string type does not clear the 90% confidence bar', () => {
    const header = ['val'];
    const rows = [['10'], ['abc'], ['20'], ['30']];
    const types = svc.inferColumnTypes(header, rows);
    expect(types[0].type).toBe('string');
    expect(types[0].confidence).toBeNull();
  });

  it('marks an all-empty column as empty', () => {
    const header = ['blank'];
    const rows = [[''], ['']];
    const types = svc.inferColumnTypes(header, rows);
    expect(types[0].empty).toBe(true);
    expect(types[0].confidence).toBeNull();
  });

  it('detects a shared currency unit and reports the column as numeric with the unit stripped', () => {
    const header = ['price'];
    const rows = [['£12.34'], ['£5.00'], ['£1,234.50']];
    const types = svc.inferColumnTypes(header, rows);
    expect(types[0].type).toBe('numeric');
    expect(types[0].unit).toBe('£');
    expect(types[0].decimalSeparator).toBe('.');
  });

  it('coerces a cell in a unit-typed column to the plain numeric value, unit stripped', () => {
    const header = ['price'];
    const rows = [['£12.34'], ['£5.00'], ['£1,234.50']];
    const [col] = svc.inferColumnTypes(header, rows);
    expect(svc.coerceValue('£1,234.50', col.type, columnFormat(col))).toBeCloseTo(1234.5);
  });

  it('does not attach unit/locale fields to a plain numeric column with no unit', () => {
    const header = ['age'];
    const rows = [['24'], ['31'], ['45']];
    const [col] = svc.inferColumnTypes(header, rows);
    expect(col.type).toBe('numeric');
    expect(col.unit).toBeUndefined();
  });
});

describe('TypeInferenceService.rowMatchesColumns', () => {
  const svc = new TypeInferenceService();

  it('matches when every confident column matches and ignores unconfident/string columns', () => {
    const columns = [
      { name: 'n', type: 'numeric' as const, confidence: 95, empty: false },
      { name: 's', type: 'string' as const, confidence: null, empty: false }
    ];
    expect(svc.rowMatchesColumns(['42', 'anything'], columns)).toBe(true);
  });

  it('fails when a confident column does not match', () => {
    const columns = [{ name: 'n', type: 'numeric' as const, confidence: 95, empty: false }];
    expect(svc.rowMatchesColumns(['not a number'], columns)).toBe(false);
  });

  it('treats an empty cell as matching regardless of column type', () => {
    const columns = [{ name: 'n', type: 'numeric' as const, confidence: 95, empty: false }];
    expect(svc.rowMatchesColumns([''], columns)).toBe(true);
    expect(svc.rowMatchesColumns([undefined as unknown as string], columns)).toBe(true);
  });
});

describe('TypeInferenceService.valueMatchesType', () => {
  const svc = new TypeInferenceService();

  it('validates numeric, date, and boolean values', () => {
    expect(svc.valueMatchesType('42', 'numeric')).toBe(true);
    expect(svc.valueMatchesType('abc', 'numeric')).toBe(false);
    expect(svc.valueMatchesType('2024-01-05', 'date')).toBe(true);
    expect(svc.valueMatchesType('yes', 'boolean')).toBe(true);
    expect(svc.valueMatchesType('maybe', 'boolean')).toBe(false);
  });

  it('accepts any value for string', () => {
    expect(svc.valueMatchesType('anything at all', 'string')).toBe(true);
  });
});

describe('TypeInferenceService.coerceValue', () => {
  const svc = new TypeInferenceService();

  it('coerces numeric text to a number', () => {
    expect(svc.coerceValue('42', 'numeric')).toBe(42);
  });

  it('returns null for a numeric column given non-numeric text', () => {
    expect(svc.coerceValue('abc', 'numeric')).toBeNull();
  });

  it('coerces boolean-like text to true/false', () => {
    expect(svc.coerceValue('yes', 'boolean')).toBe(true);
    expect(svc.coerceValue('no', 'boolean')).toBe(false);
  });

  it('returns null for empty text regardless of type', () => {
    expect(svc.coerceValue('  ', 'string')).toBeNull();
  });
});
