import { describe, expect, it } from 'vitest';
import { TypeInferenceService } from './type-inference.service';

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

  it('reports a confidence below 100 for a mixed-type column', () => {
    const header = ['val'];
    const rows = [['10'], ['abc'], ['20'], ['30']];
    const types = svc.inferColumnTypes(header, rows);
    expect(types[0].type).toBe('numeric');
    expect(types[0].confidence).toBe(75);
  });

  it('marks an all-empty column as empty', () => {
    const header = ['blank'];
    const rows = [[''], ['']];
    const types = svc.inferColumnTypes(header, rows);
    expect(types[0].empty).toBe(true);
    expect(types[0].confidence).toBeNull();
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
