import { describe, expect, it } from 'vitest';
import { detectNumericFormat, parseWithNumericFormat } from './numeric-format-detector';

describe('detectNumericFormat', () => {
  it('returns null for a column with no numeric-looking values at all', () => {
    expect(detectNumericFormat(['Male', 'Female', 'Not recorded'])).toBeNull();
  });

  it('returns null when fewer than 90% of values share a unit/shape', () => {
    // Only 2 of 5 values look numeric-with-a-unit at all.
    expect(detectNumericFormat(['£12.34', '£5.00', 'N/A', 'N/A', 'N/A'])).toBeNull();
  });

  it('detects a plain decimal column with no unit, confident in the dot as decimal', () => {
    const format = detectNumericFormat(['24.7', '60.3', '18.5', '30.4']);
    expect(format).not.toBeNull();
    expect(format!.prefix).toBe('');
    expect(format!.suffix).toBe('');
    expect(format!.decimalSeparator).toBe('.');
    expect(format!.localeDetected).toBe(true);
  });

  it('detects a shared currency prefix', () => {
    const format = detectNumericFormat(['£12.34', '£5.00', '£1,234.50']);
    expect(format).not.toBeNull();
    expect(format!.prefix).toBe('£');
    expect(parseWithNumericFormat('£1,234.50', format!)).toBeCloseTo(1234.5);
  });

  it('detects a shared percent suffix', () => {
    const format = detectNumericFormat(['15%', '20%', '7.5%']);
    expect(format).not.toBeNull();
    expect(format!.suffix).toBe('%');
    expect(parseWithNumericFormat('7.5%', format!)).toBeCloseTo(7.5);
  });

  it('resolves US-style thousands/decimal from unambiguous mixed-separator values', () => {
    const format = detectNumericFormat(['1,234.56', '2,000', '42']);
    expect(format).not.toBeNull();
    expect(format!.decimalSeparator).toBe('.');
    expect(format!.thousandsSeparator).toBe(',');
    expect(format!.localeDetected).toBe(true);
    expect(parseWithNumericFormat('1,234.56', format!)).toBeCloseTo(1234.56);
  });

  it('resolves EU-style thousands/decimal from unambiguous mixed-separator values', () => {
    const format = detectNumericFormat(['1.234,56', '2.000', '42']);
    expect(format).not.toBeNull();
    expect(format!.decimalSeparator).toBe(',');
    expect(format!.thousandsSeparator).toBe('.');
    expect(parseWithNumericFormat('1.234,56', format!)).toBeCloseTo(1234.56);
  });

  it('infers EU-style grouping when every value looks like a 3-digit-grouped whole number', () => {
    const format = detectNumericFormat(['1.234', '2.345', '10.500']);
    expect(format).not.toBeNull();
    expect(format!.decimalSeparator).toBe(',');
    expect(parseWithNumericFormat('1.234', format!)).toBeCloseTo(1234);
  });

  it('falls back to the browser locale when a column has no separator evidence at all', () => {
    const format = detectNumericFormat(['100', '200', '300']);
    expect(format).not.toBeNull();
    expect(format!.localeDetected).toBe(false);
    // Whatever the fallback separators are, a plain integer must still parse correctly -
    // this is the exact case a bad fallback could silently corrupt (see parseWithNumericFormat).
    expect(parseWithNumericFormat('100', format!)).toBe(100);
  });

  it('strips internal spaces as thousands grouping regardless of the detected decimal separator', () => {
    const format = detectNumericFormat(['1 234,56', '2 000', '42']);
    expect(format).not.toBeNull();
    expect(parseWithNumericFormat('1 234,56', format!)).toBeCloseTo(1234.56);
  });
});

describe('parseWithNumericFormat', () => {
  it('returns null for a value whose unit does not match the format', () => {
    const format = detectNumericFormat(['£12.34', '£5.00'])!;
    expect(parseWithNumericFormat('$12.34', format)).toBeNull();
    expect(parseWithNumericFormat('12.34', format)).toBeNull();
  });

  it('returns null for a value with no numeric core at all', () => {
    const format = detectNumericFormat(['12.34', '5.00'])!;
    expect(parseWithNumericFormat('abc', format)).toBeNull();
  });

  it('does not read letter-prefixed identifiers (R0001, S07) as numbers with a unit', () => {
    expect(detectNumericFormat(['R0001', 'R0002', 'R0003', 'R0004', 'R0005'])).toBeNull();
    expect(detectNumericFormat(['S07', 'S04', 'S02', 'S01', 'S08'])).toBeNull();
  });

  it('still reads a letter unit separated by a space, and symbol prefixes', () => {
    expect(detectNumericFormat(['CHF 100', 'CHF 250', 'CHF 75', 'CHF 12', 'CHF 9'])?.prefix).toBe('CHF');
    expect(detectNumericFormat(['£12', '£4.50', '£100', '£7', '£3'])?.prefix).toBe('£');
  });
});
