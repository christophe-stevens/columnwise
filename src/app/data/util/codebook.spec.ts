import { describe, expect, it } from 'vitest';
import { buildCodebook } from './codebook';
import { guessIdColumn } from './column-kind';
import { Table } from '../models/table.model';
import { ColumnInfo } from '../models/column.model';

const col = (name: string, type: ColumnInfo['type'] = 'string', label?: string): ColumnInfo => ({ name, type, confidence: null, empty: false, ...(label ? { label } : {}) });
const cell = (v: string | number | null) => ({ raw: v === null ? '' : String(v), value: v });

const table: Table = {
  columns: [col('patient_id'), col('sex', 'string', 'Sex at birth'), col('age', 'numeric')],
  rows: [
    [cell('P1'), cell('Female'), cell(34)],
    [cell('P2'), cell('Male'), cell(58)],
    [cell('P3'), cell('Female'), cell(null)],
    [cell('P4'), cell('Female'), cell(27)],
    [cell('P5'), cell('Male'), cell(45)]
  ]
};

describe('buildCodebook', () => {
  it('gives one row per variable with label, type, counts and values', () => {
    const [id, sex, age] = buildCodebook(table);
    expect(sex).toEqual({ variable: 'sex', label: 'Sex at birth', type: 'category', nonMissing: 5, missing: 0, distinct: 2, values: 'Female (3); Male (2)' });
    expect(age).toMatchObject({ type: 'number', missing: 1, nonMissing: 4 });
    expect(id.type).toBe('text');
  });

  it('gives the range of a number column, ignoring missing values (not counting them as 0)', () => {
    const many: Table = { columns: [col('age', 'numeric')], rows: Array.from({ length: 20 }, (_, k) => [cell(k === 0 ? null : 10 + k)]) };
    expect(buildCodebook(many)[0].values).toBe('11 to 29');
  });
});

describe('guessIdColumn', () => {
  it('finds an ID-like column and ignores the rest', () => {
    expect(guessIdColumn(table)).toBe('patient_id');
    expect(guessIdColumn({ columns: [col('name'), col('video')], rows: [] })).toBeNull();
  });
});
