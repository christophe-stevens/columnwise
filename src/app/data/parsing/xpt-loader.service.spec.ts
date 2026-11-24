import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { XptLoaderService } from './xpt-loader.service';
import { TypeInferenceService } from './type-inference.service';

/** Real SAS-written V8 transport fixture (not hand-rolled binary) sharing the same underlying
 *  clinical-trial-style dataset as tests/testdata/test.csv, so the assertions below exercise
 *  the actual on-disk encoding — long variable names/labels via LABELV8, IBM-float numerics,
 *  SAS DATE/DATETIME/TIME-formatted values, and SAS's numeric-only missing-value encoding. */
function fixtureFile(name: string): File {
  const buffer = readFileSync(join(__dirname, '../../../../tests/testdata', name));
  return new File([buffer], name);
}

describe('XptLoaderService', () => {
  const svc = new XptLoaderService(new TypeInferenceService());

  it('rejects non-xpt extensions', async () => {
    const file = new File(['a,b\n1,2\n'], 'data.csv', { type: 'text/csv' });
    const result = await svc.load(file);
    expect(result.ok).toBe(false);
  });

  it('rejects an empty file', async () => {
    const file = new File([], 'empty.xpt');
    const result = await svc.load(file);
    expect(result.ok).toBe(false);
  });

  it('reads the real V8 fixture into a Source with the right shape', async () => {
    const result = await svc.load(fixtureFile('test.xpt'));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.source.table.columns.length).toBe(30);
    expect(result.source.table.rows.length + (result.source.quarantine?.rows.length ?? 0)).toBe(100);
    expect(result.source.table.columns.map((c) => c.name)).toEqual([
      'id', 'site_id', 'age', 'sex', 'ethnicity', 'smoking', 'bmi', 'sbp', 'dbp', 'ldl_c', 'lpa_nmol', 'hdl_c', 'trig',
      'hba1c', 'diabetes', 'statin', 'n_meds', 'dob', 'visit_dt', 'visit_time', 'dlcn_cat', 'qrisk', 'weight_kg',
      'income_band', 'comments', 'country', 'gene_variant', 'record_no', 'tiny_val', 'consent_yn'
    ]);
  });

  it('decodes SAS DATE/DATETIME/TIME-formatted numerics into real date text, not raw day/second counts', async () => {
    const result = await svc.load(fixtureFile('test.xpt'));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const cols = result.source.table.columns.map((c) => c.name);
    const row0 = result.source.table.rows[0];
    expect(row0[cols.indexOf('dob')].raw).toBe('1965-09-13');
    expect(row0[cols.indexOf('visit_dt')].raw).toBe('2025-05-10 23:22:00');
    expect(row0[cols.indexOf('visit_time')].raw).toBe('10:16:05');
  });

  it('decodes IBM-float numerics correctly, including a small scientific-notation value', async () => {
    const result = await svc.load(fixtureFile('test.xpt'));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const cols = result.source.table.columns.map((c) => c.name);
    const row0 = result.source.table.rows[0];
    expect(row0[cols.indexOf('bmi')].value).toBeCloseTo(24.7, 6);
    expect(row0[cols.indexOf('tiny_val')].value).toBeCloseTo(1.312e-8, 15);
  });

  it("carries SAS variable labels (from LABELV8) through as each column's label", async () => {
    const result = await svc.load(fixtureFile('test.xpt'));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const byName = (name: string) => result.source.table.columns.find((c) => c.name === name);
    expect(byName('bmi')?.label).toBe('Body mass index (kg/m2)');
    expect(byName('id')?.label).toBe('Participant ID');
  });

  it("treats SAS's special-missing numeric codes (used where the CSV has sentinel text like 'Not measured') as blank, not garbage", async () => {
    const result = await svc.load(fixtureFile('test.xpt'));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const cols = result.source.table.columns.map((c) => c.name);
    const hba1cIndex = cols.indexOf('hba1c');
    const allRows = [...result.source.table.rows, ...(result.source.quarantine?.rows ?? [])];
    const hasAnyGarbage = allRows.some((row) => {
      const raw = row[hba1cIndex].raw;
      return raw !== '' && Number.isNaN(Number(raw));
    });
    expect(hasAnyGarbage).toBe(false);
  });
});
