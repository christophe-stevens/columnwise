import { describe, expect, it } from 'vitest';
import { countUnquoted, detectDelimiter } from './delimiter-detector';

describe('detectDelimiter', () => {
  it('detects comma-delimited text', () => {
    const csv = 'id,name,active\n1,Smith,true\n2,Doe,false\n';
    expect(detectDelimiter(csv)).toBe(',');
  });

  it('detects tab-delimited text', () => {
    const tsv = 'sku\tqty\tprice\nA1\t10\t9.99\nB2\t5\t3.50\n';
    expect(detectDelimiter(tsv)).toBe('\t');
  });

  it('detects semicolon-delimited text', () => {
    const csv = 'id;name\n1;Smith\n2;Doe\n';
    expect(detectDelimiter(csv)).toBe(';');
  });

  it('ignores delimiter characters inside quoted fields', () => {
    const csv = 'id,name\n1,"Smith, John"\n2,"Doe, Jane"\n';
    expect(detectDelimiter(csv)).toBe(',');
  });
});

describe('countUnquoted', () => {
  it('counts delimiters outside quotes only', () => {
    expect(countUnquoted('a,"b,c",d', ',')).toBe(2);
  });
});
