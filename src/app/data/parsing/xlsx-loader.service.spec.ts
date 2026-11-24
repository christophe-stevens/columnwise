import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as XLSX from 'xlsx';
import { XlsxLoaderService } from './xlsx-loader.service';
import { TypeInferenceService } from './type-inference.service';

function makeXlsxFile(sheets: Record<string, (string | number)[][]>, filename = 'test.xlsx'): File {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name);
  }
  const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new File([buffer], filename, {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
}

function fixtureFile(name: string): File {
  const buffer = readFileSync(join(__dirname, '../../../../tests/testdata', name));
  return new File([buffer], name);
}

describe('XlsxLoaderService', () => {
  const svc = new XlsxLoaderService(new TypeInferenceService());

  it('rejects non-xlsx extensions', async () => {
    const file = new File(['a,b\n1,2\n'], 'data.csv', { type: 'text/csv' });
    const result = await svc.readWorkbook(file);
    expect(result.ok).toBe(false);
  });

  it('rejects an empty file', async () => {
    const file = new File([], 'empty.xlsx');
    const result = await svc.readWorkbook(file);
    expect(result.ok).toBe(false);
  });

  it('rejects a workbook with no table-shaped data (below the 10-cell/2x2 minimum)', async () => {
    const file = makeXlsxFile({ Sheet1: [['id', 'name'], [1, 'Ada']] }); // 4 cells, under the minimum
    const result = await svc.readWorkbook(file);
    expect(result.ok).toBe(false);
  });

  it('reads a single-sheet workbook straight into one Source (no picker needed)', async () => {
    const file = makeXlsxFile({
      Sheet1: [
        ['id', 'name', 'active'],
        [1, 'Ada', 'true'],
        [2, 'Grace', 'false'],
        [3, 'Rosalind', 'true']
      ]
    });
    const result = await svc.readWorkbook(file);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.candidates.length).toBe(1);
    const source = result.candidates[0].buildSource();
    expect(source.name).toBe('test.xlsx');
    expect(source.table.columns.map((c) => c.name)).toEqual(['id', 'name', 'active']);
    expect(source.table.columns.map((c) => c.type)).toEqual(['numeric', 'string', 'boolean']);
    expect(source.table.rows.length).toBe(3);
    expect(source.table.rows[0].map((c) => c.value)).toEqual([1, 'Ada', true]);
  });

  it('offers every sheet in a multi-sheet workbook and names sources by file + sheet', async () => {
    const file = makeXlsxFile({
      Orders: [
        ['orderId', 'total', 'region'],
        ['A1', 10, 'east'],
        ['A2', 20, 'west'],
        ['A3', 30, 'north']
      ],
      Customers: [
        ['id', 'region', 'active'],
        ['A1', 'east', 'true'],
        ['A2', 'west', 'false'],
        ['A3', 'north', 'true']
      ]
    });
    const result = await svc.readWorkbook(file);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.candidates.map((s) => s.name)).toEqual(['Orders', 'Customers']);

    const ordersSource = result.candidates[0].buildSource();
    expect(ordersSource.name).toBe('test.xlsx: Orders');
    expect(ordersSource.table.columns.map((c) => c.name)).toEqual(['orderId', 'total', 'region']);

    const customersSource = result.candidates[1].buildSource();
    expect(customersSource.name).toBe('test.xlsx: Customers');
    expect(customersSource.table.columns.map((c) => c.name)).toEqual(['id', 'region', 'active']);
  });

  it('skips leading fully-empty rows before treating a row as the header', async () => {
    const file = makeXlsxFile({
      Sheet1: [
        ['', '', ''],
        ['id', 'name', 'active'],
        [1, 'Ada', 'true'],
        [2, 'Grace', 'false'],
        [3, 'Rosalind', 'true']
      ]
    });
    const result = await svc.readWorkbook(file);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const source = result.candidates[0].buildSource();
    expect(source.table.columns.map((c) => c.name)).toEqual(['id', 'name', 'active']);
    expect(source.table.rows.length).toBe(3);
  });

  it('splits two tables stacked in the same sheet into two candidates', async () => {
    const file = makeXlsxFile({
      Sheet1: [
        ['id', 'name', 'active'],
        [1, 'Ada', 'true'],
        [2, 'Grace', 'false'],
        [3, 'Rosalind', 'true'],
        [],
        [],
        ['sku', 'price', 'qty'],
        ['A1', 9.99, 3],
        ['A2', 4.5, 1],
        ['A3', 2.25, 7]
      ]
    });
    const result = await svc.readWorkbook(file);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.candidates.map((c) => c.name)).toEqual(['Sheet1 (Table 1)', 'Sheet1 (Table 2)']);

    const first = result.candidates[0].buildSource();
    expect(first.table.columns.map((c) => c.name)).toEqual(['id', 'name', 'active']);
    expect(first.table.rows.length).toBe(3);

    const second = result.candidates[1].buildSource();
    expect(second.table.columns.map((c) => c.name)).toEqual(['sku', 'price', 'qty']);
    expect(second.table.rows.length).toBe(3);
  });

  it('reads the real fixture (two sheets, one with a reported used-range far larger than its actual small table)', async () => {
    const result = await svc.readWorkbook(fixtureFile('test_two_tables.xlsx'));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.candidates.map((c) => c.name)).toEqual(['test', 'second table']);

    const mainTable = result.candidates[0].buildSource();
    expect(mainTable.table.columns.length).toBe(30);
    expect(mainTable.table.rows.length + (mainTable.quarantine?.rows.length ?? 0)).toBe(100);

    const lookupTable = result.candidates[1].buildSource();
    expect(lookupTable.table.columns.map((c) => c.name)).toEqual(['site_id', 'Site']);
    expect(lookupTable.table.rows.length).toBe(12);
  });
});
