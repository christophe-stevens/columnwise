import { describe, expect, it } from 'vitest';
import { JoinService } from './join.service';
import { Table } from '../models/table.model';

function makeTable(colName: string, values: number[]): Table {
  return {
    columns: [{ name: colName, type: 'numeric', confidence: 100, empty: false }],
    rows: values.map((v) => [{ raw: String(v), value: v }])
  };
}

describe('JoinService.analyze — cardinality validation', () => {
  const svc = new JoinService();

  it('true one-to-one data: asserting one-to-one produces no warning', () => {
    const left = makeTable('id', [1, 2, 3]);
    const right = makeTable('id', [1, 2, 3]);
    const result = svc.analyze(left, right, ['id'], ['id'], 'one-to-one', 'inner');
    expect(result.cardinalityHolds).toBe(true);
    expect(result.cardinalityWarning).toBeNull();
  });

  it('asserted one-to-one with right-side duplicates warns, names the right side, and reports the exact extra-row count', () => {
    const left = makeTable('id', [1, 2, 3]);
    const right = makeTable('id', [1, 1, 2, 3]); // id=1 duplicated on the right
    const result = svc.analyze(left, right, ['id'], ['id'], 'one-to-one', 'inner');
    expect(result.cardinalityHolds).toBe(false);
    expect(result.cardinalityWarning).toContain('right');
    expect(result.cardinalityWarning).toContain('1 duplicate value');
    // key 1: 1 left row * 2 right rows = 2 pairs, one-to-one expects 1 -> 1 extra row
    expect(result.cardinalityWarning).toContain('1 extra row');
  });

  it('asserted one-to-many with left-side duplicates warns about the left side', () => {
    const left = makeTable('id', [1, 1, 2, 3]); // id=1 duplicated on the left
    const right = makeTable('id', [1, 2, 3]);
    const result = svc.analyze(left, right, ['id'], ['id'], 'one-to-many', 'inner');
    expect(result.cardinalityHolds).toBe(false);
    expect(result.cardinalityWarning).toContain('left');
    expect(result.cardinalityWarning).toContain('1 duplicate value');
  });

  it('asserted many-to-one with right-side duplicates warns about the right side (symmetric case)', () => {
    const left = makeTable('id', [1, 2, 3]);
    const right = makeTable('id', [1, 1, 2, 3]); // id=1 duplicated on the right
    const result = svc.analyze(left, right, ['id'], ['id'], 'many-to-one', 'inner');
    expect(result.cardinalityHolds).toBe(false);
    expect(result.cardinalityWarning).toContain('right');
  });

  it('one-to-many tolerates right-side duplicates (that is the point of the assertion)', () => {
    const left = makeTable('id', [1, 2, 3]);
    const right = makeTable('id', [1, 1, 2, 3]);
    const result = svc.analyze(left, right, ['id'], ['id'], 'one-to-many', 'inner');
    expect(result.cardinalityHolds).toBe(true);
    expect(result.cardinalityWarning).toBeNull();
  });
});

describe('JoinService.analyze — pre-merge report formulas', () => {
  const svc = new JoinService();
  // Hand-computed: left keys [1,1,2,3], right keys [1,2,2,4]
  // matched pairs: key1 (2 left * 1 right = 2) + key2 (1 left * 2 right = 2) = 4
  // unmatched left: key3 (1 row)
  // unmatched right: key4 (1 row)
  const left = makeTable('id', [1, 1, 2, 3]);
  const right = makeTable('id', [1, 2, 2, 4]);

  it('computes matchedPairs and unmatched counts exactly', () => {
    const result = svc.analyze(left, right, ['id'], ['id'], 'one-to-many', 'inner');
    expect(result.matchedPairs).toBe(4);
    expect(result.unmatchedLeftRowCount).toBe(1);
    expect(result.unmatchedRightRowCount).toBe(1);
  });

  it('computes expectedOutputRowCount per join type', () => {
    const inner = svc.analyze(left, right, ['id'], ['id'], 'one-to-many', 'inner');
    const leftJoin = svc.analyze(left, right, ['id'], ['id'], 'one-to-many', 'left');
    const rightJoin = svc.analyze(left, right, ['id'], ['id'], 'one-to-many', 'right');
    const full = svc.analyze(left, right, ['id'], ['id'], 'one-to-many', 'full');

    expect(inner.expectedOutputRowCount).toBe(4);
    expect(leftJoin.expectedOutputRowCount).toBe(5);
    expect(rightJoin.expectedOutputRowCount).toBe(5);
    expect(full.expectedOutputRowCount).toBe(6);
  });
});

describe('JoinService.execute', () => {
  const svc = new JoinService();
  const left = makeTable('id', [1, 1, 2, 3]);
  const right = makeTable('id', [1, 2, 2, 4]);

  it('produces expectedOutputRowCount-many rows for each join type', () => {
    expect(svc.execute(left, right, ['id'], ['id'], 'inner').rows.length).toBe(4);
    expect(svc.execute(left, right, ['id'], ['id'], 'left').rows.length).toBe(5);
    expect(svc.execute(left, right, ['id'], ['id'], 'right').rows.length).toBe(5);
    expect(svc.execute(left, right, ['id'], ['id'], 'full').rows.length).toBe(6);
  });

  it('fills unmatched columns with null on a left join', () => {
    const result = svc.execute(left, right, ['id'], ['id'], 'left');
    const unmatchedRow = result.rows.find((r) => r[0].value === 3);
    expect(unmatchedRow).toBeDefined();
    // left.id (3), right.id -> null
    expect(unmatchedRow![1].value).toBeNull();
  });

  it('renames a colliding right column with a _2 suffix', () => {
    const result = svc.execute(left, right, ['id'], ['id'], 'inner');
    expect(result.columns.map((c) => c.name)).toEqual(['id', 'id_2']);
  });

  it('treats null key components as unmatched on both sides', () => {
    const leftWithNull: Table = {
      columns: [{ name: 'id', type: 'numeric', confidence: 100, empty: false }],
      rows: [...left.rows, [{ raw: '', value: null }]]
    };
    const result = svc.analyze(leftWithNull, right, ['id'], ['id'], 'one-to-many', 'left');
    expect(result.unmatchedLeftRowCount).toBe(2); // the id=3 row + the null-key row
  });
});
