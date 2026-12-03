import { describe, expect, it } from 'vitest';
import { RenameService, harmonisedRenames, toSnakeCase } from './rename.service';
import { Table } from '../models/table.model';
import { RenameStep } from '../models/step.model';

const table: Table = {
  columns: [
    { name: 'Patient ID', type: 'string', confidence: null, empty: false },
    { name: 'Age', type: 'string', confidence: null, empty: false }
  ],
  rows: [
    [{ raw: 'P1', value: 'P1' }, { raw: '34', value: '34' }],
    [{ raw: 'P2', value: 'P2' }, { raw: '', value: null }]
  ]
};
const step = (renames: { from: string; to: string }[]): RenameStep => ({ id: 's', type: 'rename', input: { kind: 'source', sourceId: 'a' }, renames });

describe('RenameService', () => {
  it('renames columns and keeps every row and cell unchanged', () => {
    const { output, renamedCount } = new RenameService().execute(table, step([{ from: 'Patient ID', to: 'patient_id' }]));
    expect(output.columns.map((c) => c.name)).toEqual(['patient_id', 'Age']);
    expect(output.rows).toBe(table.rows);
    expect(renamedCount).toBe(1);
  });

  it('skips empty targets and unknown columns', () => {
    const { renamedCount } = new RenameService().execute(table, step([{ from: 'Age', to: ' ' }, { from: 'Nope', to: 'x' }]));
    expect(renamedCount).toBe(0);
  });

  it('refuses a rename that would create two columns with the same name', () => {
    expect(() => new RenameService().execute(table, step([{ from: 'Age', to: 'Patient ID' }]))).toThrow(/Two columns/);
  });
});

describe('harmonising names', () => {
  it('converts to snake case', () => {
    expect(toSnakeCase('Patient ID (years)')).toBe('patient_id_years');
    expect(toSnakeCase('visitDate')).toBe('visit_date');
    expect(toSnakeCase('Âge')).toBe('age');
    expect(toSnakeCase('2nd dose')).toBe('v_2nd_dose');
  });

  it('de-duplicates clashes and skips names already harmonised', () => {
    expect(harmonisedRenames(['Age', 'AGE', 'site_id'])).toEqual([
      { from: 'Age', to: 'age' },
      { from: 'AGE', to: 'age_2' }
    ]);
  });
});
