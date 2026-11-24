import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RdsLoaderService } from './rds-loader.service';
import { TypeInferenceService } from './type-inference.service';

/** Real R-written fixtures (saveRDS()/save(), not hand-rolled binary) sharing the same
 *  underlying clinical-trial-style dataset as tests/testdata/test.csv. test.rds is a plain
 *  single data.frame; test.RData is the same data.frame saved via save() under a variable
 *  name; test_two_df.rds is a single .rds whose root is an unnamed list of two data.frames —
 *  the multi-table case this format's root-scanning rule exists for. */
function fixtureFile(name: string): File {
  const buffer = readFileSync(join(__dirname, '../../../../tests/testdata', name));
  return new File([buffer], name);
}

describe('RdsLoaderService', () => {
  const svc = new RdsLoaderService(new TypeInferenceService());

  it('rejects non-rds/RData extensions', async () => {
    const file = new File(['a,b\n1,2\n'], 'data.csv', { type: 'text/csv' });
    const result = await svc.load(file);
    expect(result.ok).toBe(false);
  });

  it('rejects an empty file', async () => {
    const file = new File([], 'empty.rds');
    const result = await svc.load(file);
    expect(result.ok).toBe(false);
  });

  it('reads a plain single data.frame .rds into one candidate', async () => {
    const result = await svc.load(fixtureFile('test.rds'));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.candidates.length).toBe(1);
    const source = result.candidates[0].buildSource();
    expect(source.table.columns.length).toBe(30);
    expect(source.table.rows.length + (source.quarantine?.rows.length ?? 0)).toBe(100);
  });

  it('reads an .RData workspace holding one data.frame into one candidate', async () => {
    const result = await svc.load(fixtureFile('test.RData'));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.candidates.length).toBe(1);
    const source = result.candidates[0].buildSource();
    expect(source.table.columns.length).toBe(30);
  });

  it('offers two candidates for an .rds whose root is an unnamed list of two data.frames', async () => {
    const result = await svc.load(fixtureFile('test_two_df.rds'));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.candidates.length).toBe(2);
    for (const candidate of result.candidates) {
      const source = candidate.buildSource();
      expect(source.table.columns.length).toBe(30);
      expect(source.table.rows.length + (source.quarantine?.rows.length ?? 0)).toBe(100);
    }
  });

  it('resolves factor levels and haven::labelled value labels to their text', async () => {
    const result = await svc.load(fixtureFile('test.rds'));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const source = result.candidates[0].buildSource();
    const byName = (name: string) => source.table.columns.findIndex((c) => c.name === name);
    expect(source.table.rows[0][byName('sex')].value).toBe('Male'); // haven_labelled
    expect(source.table.rows[0][byName('ethnicity')].value).toBe('Black'); // base factor
  });

  it('decodes Date/POSIXct/hms-classed columns into real date text, not raw day/second counts', async () => {
    const result = await svc.load(fixtureFile('test.rds'));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const source = result.candidates[0].buildSource();
    const cols = source.table.columns.map((c) => c.name);
    const row0 = source.table.rows[0];
    expect(row0[cols.indexOf('dob')].raw).toBe('1965-09-13');
    expect(row0[cols.indexOf('visit_dt')].raw).toBe('2025-05-10 23:22:00');
    expect(row0[cols.indexOf('visit_time')].raw).toBe('10:16:05');
  });

  it("distinguishes haven's tagged-missing codes (e.g. 'Not measured' vs 'Refused') instead of collapsing them to the same value", async () => {
    const result = await svc.load(fixtureFile('test.rds'));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const source = result.candidates[0].buildSource();
    const hba1cIndex = source.table.columns.findIndex((c) => c.name === 'hba1c');
    const allRows = [...source.table.rows, ...(source.quarantine?.rows ?? [])];
    const seen = new Set(allRows.map((row) => row[hba1cIndex].raw).filter((v) => v === 'Not measured' || v === 'Refused'));
    expect(seen.has('Not measured')).toBe(true);
    expect(seen.has('Refused')).toBe(true);
  });
});
