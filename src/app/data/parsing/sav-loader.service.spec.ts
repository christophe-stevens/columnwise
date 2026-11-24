import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SavLoaderService } from './sav-loader.service';
import { TypeInferenceService } from './type-inference.service';

/** Real SPSS-written fixtures (via ReadStat's own writer, not hand-rolled binary) sharing the
 *  same underlying clinical-trial-style dataset as tests/testdata/test.csv — test.sav plain
 *  byte-code-compressed, test.zsav additionally zlib-block-compressed on top of that. */
function fixtureFile(name: string): File {
  const buffer = readFileSync(join(__dirname, '../../../../tests/testdata', name));
  return new File([buffer], name);
}

describe.each(['test.sav', 'test.zsav'])('SavLoaderService (%s)', (fixtureName) => {
  const svc = new SavLoaderService(new TypeInferenceService());

  it('reads the real fixture into a Source with the right shape', async () => {
    const result = await svc.load(fixtureFile(fixtureName));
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

  it('resolves SPSS value labels to their text, not the underlying numeric code', async () => {
    const result = await svc.load(fixtureFile(fixtureName));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const sexIndex = result.source.table.columns.findIndex((c) => c.name === 'sex');
    expect(result.source.table.rows[0][sexIndex].value).toBe('Male');
    expect(result.source.table.rows[1][sexIndex].value).toBe('Female');
  });

  it('decodes SPSS DATE/DATETIME/TIME-formatted numerics into real date text', async () => {
    const result = await svc.load(fixtureFile(fixtureName));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const cols = result.source.table.columns.map((c) => c.name);
    const row0 = result.source.table.rows[0];
    expect(row0[cols.indexOf('dob')].raw).toBe('1965-09-13');
    expect(row0[cols.indexOf('visit_dt')].raw).toBe('2025-05-10 23:22:00');
    expect(row0[cols.indexOf('visit_time')].raw).toBe('10:16:05');
  });

  it('reconstructs a very-long-string column correctly across its segment boundary (comments spans two segments past 255 chars)', async () => {
    const result = await svc.load(fixtureFile(fixtureName));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const commentsIndex = result.source.table.columns.findIndex((c) => c.name === 'comments');
    // Row 1's comment is long enough to span the 252-char segment boundary; naively keeping
    // each segment's full padding byte instead of dropping it inserts a spurious space right
    // at that boundary ("nnp tsvcnfr" instead of the real "nnptsvcnfr").
    expect(result.source.table.rows[1][commentsIndex].raw).toContain('azcxov nnptsvcnfr yt');
    expect(result.source.table.rows[1][commentsIndex].raw).not.toContain('nnp tsvcnfr');
  });

  it("carries SPSS variable labels through as each column's label", async () => {
    const result = await svc.load(fixtureFile(fixtureName));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const byName = (name: string) => result.source.table.columns.find((c) => c.name === name);
    expect(byName('bmi')?.label).toBe('Body mass index (kg/m2)');
    expect(byName('id')?.label).toBe('Participant ID');
  });

  it("treats SPSS's numeric-only missing encoding (used where the CSV has sentinel text like 'Not measured') as blank, not garbage", async () => {
    const result = await svc.load(fixtureFile(fixtureName));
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

describe('SavLoaderService', () => {
  const svc = new SavLoaderService(new TypeInferenceService());

  it('rejects non-sav extensions', async () => {
    const file = new File(['a,b\n1,2\n'], 'data.csv', { type: 'text/csv' });
    const result = await svc.load(file);
    expect(result.ok).toBe(false);
  });

  it('rejects an empty file', async () => {
    const file = new File([], 'empty.sav');
    const result = await svc.load(file);
    expect(result.ok).toBe(false);
  });
});
