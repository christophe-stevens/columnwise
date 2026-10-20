import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DtaLoaderService } from './dta-loader.service';
import { TypeInferenceService } from './type-inference.service';

/** Real Stata-written fixtures (generated with pandas' to_stata, format 118) — not hand-rolled
 *  binary, so the missing-value and value-label assertions below exercise the actual Stata
 *  on-disk encoding, not a guess at what it looks like. */
function fixtureFile(name: string): File {
  const buffer = readFileSync(join(__dirname, 'test-fixtures', name));
  return new File([buffer], name);
}

describe('DtaLoaderService', () => {
  const svc = new DtaLoaderService(new TypeInferenceService());

  it('rejects non-dta extensions', async () => {
    const file = new File(['a,b\n1,2\n'], 'data.csv', { type: 'text/csv' });
    const result = await svc.load(file);
    expect(result.ok).toBe(false);
  });

  it('rejects an empty file', async () => {
    const file = new File([], 'empty.dta');
    const result = await svc.load(file);
    expect(result.ok).toBe(false);
  });

  it('reads a plain Stata file into a Source', async () => {
    const result = await svc.load(fixtureFile('basic.dta'));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.source.name).toBe('basic.dta');
    expect(result.source.table.columns.map((c) => c.name)).toEqual(['id', 'name', 'score']);
    expect(result.source.table.rows.map((row) => row.map((c) => c.value))).toEqual([
      [1, 'Ada', 95.5],
      [2, 'Grace', 88],
      [3, 'Rosalind', 91.25]
    ]);
  });

  it('resolves Stata value labels to their text, not the underlying code', async () => {
    const result = await svc.load(fixtureFile('labelled.dta'));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const sexColumnIndex = result.source.table.columns.findIndex((c) => c.name === 'sex');
    const sexValues = result.source.table.rows.map((row) => row[sexColumnIndex].value);
    expect(sexValues).toEqual(['Male', 'Female', 'Male']);
  });

  it('treats a Stata missing-value sentinel as a blank cell, not a huge number', async () => {
    const result = await svc.load(fixtureFile('missing.dta'));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const measurementIndex = result.source.table.columns.findIndex((c) => c.name === 'measurement');
    const values = result.source.table.rows.map((row) => row[measurementIndex].value);
    expect(values).toEqual([12.5, 7.25, null]);
  });
});
