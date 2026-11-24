import { describe, expect, it } from 'vitest';
import { ibmHexFloatToNumber } from './ibm-float';

function bytes(...values: number[]): Uint8Array {
  return new Uint8Array(values);
}

describe('ibmHexFloatToNumber', () => {
  it('decodes zero', () => {
    expect(ibmHexFloatToNumber(bytes(0, 0, 0, 0, 0, 0, 0, 0))).toBe(0);
  });

  it('decodes 1.0 (the well-known IBM/370 bit pattern 0x4110000000000000)', () => {
    expect(ibmHexFloatToNumber(bytes(0x41, 0x10, 0, 0, 0, 0, 0, 0))).toBe(1);
  });

  it('decodes -1.0 (sign bit set on the same magnitude)', () => {
    expect(ibmHexFloatToNumber(bytes(0xc1, 0x10, 0, 0, 0, 0, 0, 0))).toBe(-1);
  });

  it('decodes the +/-Infinity sentinel ReadStat documents (sign bit in the top byte)', () => {
    expect(ibmHexFloatToNumber(bytes(0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff))).toBe(-Infinity);
    expect(ibmHexFloatToNumber(bytes(0x7f, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff))).toBe(Infinity);
  });

  it('rejects a buffer that is not exactly 8 bytes', () => {
    expect(() => ibmHexFloatToNumber(bytes(0, 0, 0, 0))).toThrow();
  });
});
