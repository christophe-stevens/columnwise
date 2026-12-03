import { describe, expect, it } from 'vitest';
import { cellText, tableToCsv } from './export-helpers';
import { Table } from '../models/table.model';
import { FileLoaderService } from '../parsing/file-loader.service';
import { CsvParserService } from '../parsing/csv-parser.service';
import { TypeInferenceService } from '../parsing/type-inference.service';

describe('cellText', () => {
  it('uses the text as written, falling back to a computed value', () => {
    expect(cellText({ raw: 'yes', value: true })).toBe('yes');
    expect(cellText({ raw: '007', value: 7 })).toBe('007');
    expect(cellText({ raw: '', value: 42 })).toBe('42'); // e.g. a summary's count
    expect(cellText({ raw: '', value: null })).toBe('');
  });
});

describe('tableToCsv', () => {
  it('quotes values that need it', () => {
    const t: Table = {
      columns: [{ name: 'a', type: 'string', confidence: null, empty: false }],
      rows: [[{ raw: 'x, "y"', value: 'x, "y"' }]]
    };
    expect(tableToCsv(t)).toBe('a\n"x, ""y"""');
  });

  it('convert is lossless: a CSV loaded with type detection off comes back identical', async () => {
    const input = 'id,age,consent,amount\nR0001,34,yes,007\nR0002,unknown,no,1.50\nR0003,,yes,"1,234"';
    const loader = new FileLoaderService(new CsvParserService(), new TypeInferenceService());
    const result = await loader.load(new File([input], 'x.csv', { type: 'text/csv' }), { autoType: false });
    if (!result.ok) throw new Error(result.error);
    expect(tableToCsv(result.source.table)).toBe(input);
  });
});
