import { describe, expect, it } from 'vitest';
import { buildSourceTable } from './table-builder';
import { TypeInferenceService } from './type-inference.service';
import { Source } from '../models/source.model';
import { formatPercent, restoreSetAside, retypeSource, summariseLoad } from './set-aside';

const ti = new TypeInferenceService();
const header = ['id', 'age', 'region'];
const rows = [
  ['R1', 'unknown', 'North'],
  ['R2', '45y', 'South'],
  ['R3', '', 'North'],
  ...Array.from({ length: 30 }, (_, i) => [`R${i + 4}`, String(20 + i), i % 2 ? 'North' : 'South'])
];

function load(autoType: boolean): Source {
  const built = buildSourceTable(header, rows, ti, { autoType });
  return { id: 's', name: 'x.csv', addedAt: '', delimiter: ',', table: built.table, quarantine: built.quarantine.rows.length ? built.quarantine : undefined, origin: built.origin, fileMeta: { sizeBytes: 0, lastModified: 0 } };
}

describe('summariseLoad', () => {
  it('counts column kinds and set-aside rows, with real examples', () => {
    const s = summariseLoad(load(true), ti);
    expect(s.columnsLine).toBe('3 columns: 1 number, 1 category, 1 text.');
    expect(s.rowsLine).toBe('2 rows (6.1%) don’t match their column type.');
    expect(s.reasons).toEqual([{ column: 'age', sentence: "Column 'age': 'unknown' and '45y' are not numbers.", rowCount: 2 }]);
  });

  it('says every row matches when nothing is set aside', () => {
    expect(summariseLoad(load(false), ti).rowsLine).toBe('Every row matches its column type.');
  });
});

describe('re-typing', () => {
  it('turning detection on and off moves rows in and out without losing any', () => {
    const off = load(false);
    const on = retypeSource(off, { autoType: true }, ti);
    expect(on.table.rows.length + (on.quarantine?.rows.length ?? 0)).toBe(rows.length);
    expect(on.quarantine?.rows.length).toBe(2);
    const backOff = retypeSource(on, { autoType: false }, ti);
    expect(backOff.table.rows.length).toBe(rows.length);
    expect(backOff.quarantine).toBeUndefined();
  });

  it('restores set-aside rows in one click, values as written', () => {
    const restored = restoreSetAside(load(true), { autoType: true }, ti);
    expect(restored.table.rows.length).toBe(rows.length);
    expect(restored.quarantine).toBeUndefined();
    expect(restored.typeOverrides).toEqual({ age: 'string' });
    expect(restored.table.rows[0][1].value).toBe('unknown');
  });
});

describe('formatPercent', () => {
  it('formats small and large shares', () => {
    expect(formatPercent(38, 9500)).toBe('0.4%');
    expect(formatPercent(1, 100000)).toBe('<0.1%');
    expect(formatPercent(50, 100)).toBe('50%');
  });
});
