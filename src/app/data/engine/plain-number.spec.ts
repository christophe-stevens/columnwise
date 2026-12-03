import { describe, expect, it } from 'vitest';
import { asPlainNumber } from './plain-number';

describe('asPlainNumber', () => {
  it('reads numbers and plain numeric text', () => {
    expect(asPlainNumber(45)).toBe(45);
    expect(asPlainNumber('45')).toBe(45);
    expect(asPlainNumber(' -3.5 ')).toBe(-3.5);
    expect(asPlainNumber('.5')).toBe(0.5);
    expect(asPlainNumber('1e-3')).toBe(0.001);
  });

  it('does not guess', () => {
    for (const v of ['45y', '1,234', 'unknown', '', null, true, 'R0001', '2026-01-02']) expect(asPlainNumber(v)).toBeNull();
  });
});
