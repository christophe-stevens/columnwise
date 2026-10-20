import { describe, expect, it } from 'vitest';
import { AggregateService } from './aggregate.service';
import { Table } from '../models/table.model';

function makeSalesTable(): Table {
  // region, amount
  const data: [string, number][] = [
    ['east', 10],
    ['east', 20],
    ['east', 30],
    ['west', 100],
    ['west', 300]
  ];
  return {
    columns: [
      { name: 'region', type: 'string', confidence: 100, empty: false },
      { name: 'amount', type: 'numeric', confidence: 100, empty: false }
    ],
    rows: data.map(([region, amount]) => [
      { raw: region, value: region },
      { raw: String(amount), value: amount }
    ])
  };
}

describe('AggregateService.execute', () => {
  const svc = new AggregateService();

  it('groups by one column and computes sum/count/mean/median', () => {
    const table = makeSalesTable();
    const result = svc.execute(table, ['region'], [
      { column: 'amount', aggregations: ['sum', 'count', 'mean', 'median'] }
    ]);

    expect(result.columns.map((c) => c.name)).toEqual([
      'region',
      'amount_sum',
      'amount_count',
      'amount_mean',
      'amount_median'
    ]);
    expect(result.rows.length).toBe(2);

    const east = result.rows.find((r) => r[0].value === 'east')!;
    expect(east.map((c) => c.value)).toEqual(['east', 60, 3, 20, 20]);

    const west = result.rows.find((r) => r[0].value === 'west')!;
    expect(west.map((c) => c.value)).toEqual(['west', 400, 2, 200, 200]);
  });

  it('outputs ci95 as two numeric columns when ciDisplay is twoColumns', () => {
    const table = makeSalesTable();
    const result = svc.execute(table, ['region'], [
      { column: 'amount', aggregations: ['ci95'], ciDisplay: 'twoColumns' }
    ]);
    expect(result.columns.map((c) => c.name)).toEqual(['region', 'amount_ci95_lower', 'amount_ci95_upper']);
    expect(result.columns[1].type).toBe('numeric');
    const east = result.rows.find((r) => r[0].value === 'east')!;
    expect(typeof east[1].value).toBe('number');
    expect(typeof east[2].value).toBe('number');
    expect((east[1].value as number) < (east[2].value as number)).toBe(true);
  });

  it('outputs ci95 as one formatted string column when ciDisplay is oneFormatted', () => {
    const table = makeSalesTable();
    const result = svc.execute(table, ['region'], [
      { column: 'amount', aggregations: ['ci95'], ciDisplay: 'oneFormatted' }
    ]);
    expect(result.columns.map((c) => c.name)).toEqual(['region', 'amount_ci95']);
    expect(result.columns[1].type).toBe('string');
    const east = result.rows.find((r) => r[0].value === 'east')!;
    expect(east[1].value).toMatch(/^-?\d+(\.\d+)? ± \d+(\.\d+)?$/);
  });

  it('reports "insufficient data" for ci95 with fewer than 2 values, not NaN', () => {
    const table: Table = {
      columns: [
        { name: 'region', type: 'string', confidence: 100, empty: false },
        { name: 'amount', type: 'numeric', confidence: 100, empty: false }
      ],
      rows: [[{ raw: 'north', value: 'north' }, { raw: '5', value: 5 }]]
    };
    const oneCol = svc.execute(table, ['region'], [{ column: 'amount', aggregations: ['ci95'], ciDisplay: 'oneFormatted' }]);
    expect(oneCol.rows[0][1].value).toBe('insufficient data');

    const twoCol = svc.execute(table, ['region'], [{ column: 'amount', aggregations: ['ci95'], ciDisplay: 'twoColumns' }]);
    expect(twoCol.rows[0][1].value).toBeNull();
    expect(twoCol.rows[0][2].value).toBeNull();
  });

  it('groups by multiple columns independently', () => {
    const table: Table = {
      columns: [
        { name: 'region', type: 'string', confidence: 100, empty: false },
        { name: 'tier', type: 'string', confidence: 100, empty: false },
        { name: 'amount', type: 'numeric', confidence: 100, empty: false }
      ],
      rows: [
        [{ raw: 'east', value: 'east' }, { raw: 'a', value: 'a' }, { raw: '10', value: 10 }],
        [{ raw: 'east', value: 'east' }, { raw: 'b', value: 'b' }, { raw: '20', value: 20 }],
        [{ raw: 'east', value: 'east' }, { raw: 'a', value: 'a' }, { raw: '5', value: 5 }]
      ]
    };
    const result = svc.execute(table, ['region', 'tier'], [{ column: 'amount', aggregations: ['sum'] }]);
    expect(result.rows.length).toBe(2);
    const groupA = result.rows.find((r) => r[1].value === 'a')!;
    expect(groupA[2].value).toBe(15);
  });

  // Regression: count() was previously computed from the same numeric-only value list as
  // sum/mean/median, so counting a non-numeric column (e.g. a string id/region column, or
  // the group-by column itself) always returned 0.
  it('counts non-numeric column values correctly (regression: count on a string column)', () => {
    const table = makeSalesTable(); // region is a string column
    const result = svc.execute(table, ['region'], [{ column: 'region', aggregations: ['count'] }]);
    const east = result.rows.find((r) => r[0].value === 'east')!;
    const west = result.rows.find((r) => r[0].value === 'west')!;
    expect(east[1].value).toBe(3);
    expect(west[1].value).toBe(2);
  });

  it('count excludes null/missing values but includes non-numeric ones', () => {
    const table: Table = {
      columns: [
        { name: 'region', type: 'string', confidence: 100, empty: false },
        { name: 'note', type: 'string', confidence: 100, empty: false }
      ],
      rows: [
        [{ raw: 'east', value: 'east' }, { raw: 'ok', value: 'ok' }],
        [{ raw: 'east', value: 'east' }, { raw: '', value: null }],
        [{ raw: 'east', value: 'east' }, { raw: 'ok', value: 'ok' }]
      ]
    };
    const result = svc.execute(table, ['region'], [{ column: 'note', aggregations: ['count'] }]);
    expect(result.rows[0][1].value).toBe(2);
  });

  it('countDistinct dedupes values within a group via a Set, on any column type', () => {
    const table: Table = {
      columns: [
        { name: 'last_name', type: 'string', confidence: 100, empty: false },
        { name: 'id', type: 'numeric', confidence: 100, empty: false }
      ],
      rows: [
        [{ raw: 'Smith', value: 'Smith' }, { raw: '1', value: 1 }],
        [{ raw: 'Smith', value: 'Smith' }, { raw: '1', value: 1 }], // duplicate id within the group
        [{ raw: 'Smith', value: 'Smith' }, { raw: '2', value: 2 }],
        [{ raw: 'Jones', value: 'Jones' }, { raw: '3', value: 3 }]
      ]
    };
    const result = svc.execute(table, ['last_name'], [{ column: 'id', aggregations: ['count', 'countDistinct'] }]);
    expect(result.columns.map((c) => c.name)).toEqual(['last_name', 'id_count', 'id_countDistinct']);

    const smith = result.rows.find((r) => r[0].value === 'Smith')!;
    expect(smith[1].value).toBe(3); // count: all 3 rows
    expect(smith[2].value).toBe(2); // countDistinct: ids 1 and 2

    const jones = result.rows.find((r) => r[0].value === 'Jones')!;
    expect(jones[1].value).toBe(1);
    expect(jones[2].value).toBe(1);
  });
});
