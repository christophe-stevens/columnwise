import { describe, expect, it } from 'vitest';
import { CsvParserService } from './csv-parser.service';

describe('CsvParserService', () => {
  const parser = new CsvParserService();

  it('parses a simple comma-delimited table', () => {
    const rows = parser.parse('id,name\n1,Smith\n2,Doe\n', ',');
    expect(rows).toEqual([
      ['id', 'name'],
      ['1', 'Smith'],
      ['2', 'Doe']
    ]);
  });

  it('handles quoted fields containing the delimiter and escaped quotes', () => {
    const csv = 'id,name,note\n1,"Smith, John","He said ""hi"""\n';
    const rows = parser.parse(csv, ',');
    expect(rows).toEqual([
      ['id', 'name', 'note'],
      ['1', 'Smith, John', 'He said "hi"']
    ]);
  });

  it('parses tab-delimited text', () => {
    const rows = parser.parse('a\tb\n1\t2\n', '\t');
    expect(rows).toEqual([
      ['a', 'b'],
      ['1', '2']
    ]);
  });

  it('drops a single trailing empty row from a final newline', () => {
    const rows = parser.parse('a,b\n1,2\n', ',');
    expect(rows.length).toBe(2);
  });

  it('handles CRLF line endings', () => {
    const rows = parser.parse('a,b\r\n1,2\r\n', ',');
    expect(rows).toEqual([
      ['a', 'b'],
      ['1', '2']
    ]);
  });
});
