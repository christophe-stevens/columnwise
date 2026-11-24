import { describe, expect, it } from 'vitest';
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

  it('reads a single-sheet workbook straight into one Source (no picker needed)', async () => {
    const file = makeXlsxFile({
      Sheet1: [
        ['id', 'name', 'active'],
        [1, 'Ada', 'true'],
        [2, 'Grace', 'false']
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
    expect(source.table.rows.length).toBe(2);
    expect(source.table.rows[0].map((c) => c.value)).toEqual([1, 'Ada', true]);
  });

  it('offers every sheet in a multi-sheet workbook and names sources by file + sheet', async () => {
    const file = makeXlsxFile({
      Orders: [
        ['orderId', 'total'],
        ['A1', 10]
      ],
      Customers: [
        ['id', 'region'],
        ['A1', 'east']
      ]
    });
    const result = await svc.readWorkbook(file);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.candidates.map((s) => s.name)).toEqual(['Orders', 'Customers']);

    const ordersSource = result.candidates[0].buildSource();
    expect(ordersSource.name).toBe('test.xlsx: Orders');
    expect(ordersSource.table.columns.map((c) => c.name)).toEqual(['orderId', 'total']);

    const customersSource = result.candidates[1].buildSource();
    expect(customersSource.name).toBe('test.xlsx: Customers');
    expect(customersSource.table.columns.map((c) => c.name)).toEqual(['id', 'region']);
  });

  it('skips leading fully-empty rows before treating a row as the header', async () => {
    const file = makeXlsxFile({
      Sheet1: [
        ['', ''],
        ['id', 'name'],
        [1, 'Ada']
      ]
    });
    const result = await svc.readWorkbook(file);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const source = result.candidates[0].buildSource();
    expect(source.table.columns.map((c) => c.name)).toEqual(['id', 'name']);
    expect(source.table.rows.length).toBe(1);
  });
});
