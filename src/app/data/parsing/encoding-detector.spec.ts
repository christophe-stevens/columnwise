import { describe, expect, it } from 'vitest';
import { decodeTextBuffer, decodeWithCodepage } from './encoding-detector';

function bytes(...values: number[]): ArrayBuffer {
  return new Uint8Array(values).buffer;
}

describe('decodeTextBuffer', () => {
  it('decodes plain ASCII/UTF-8 text with no BOM', () => {
    const result = decodeTextBuffer(new TextEncoder().encode('hello,world').buffer);
    expect(result.text).toBe('hello,world');
    expect(result.encoding).toBe('utf-8');
    expect(result.bomStripped).toBe(false);
  });

  it('strips a UTF-8 BOM and decodes the rest as utf-8', () => {
    const withBom = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('café')]);
    const result = decodeTextBuffer(withBom.buffer);
    expect(result.text).toBe('café');
    expect(result.encoding).toBe('utf-8');
    expect(result.bomStripped).toBe(true);
  });

  it('decodes a UTF-16LE BOM', () => {
    // "ab" in UTF-16LE with a BOM.
    const buf = bytes(0xff, 0xfe, 0x61, 0x00, 0x62, 0x00);
    const result = decodeTextBuffer(buf);
    expect(result.text).toBe('ab');
    expect(result.encoding).toBe('utf-16le');
    expect(result.bomStripped).toBe(true);
  });

  it('falls back to windows-1252 when the bytes are not valid UTF-8', () => {
    // 0xE9 alone is not valid UTF-8 but is 'é' in windows-1252.
    const buf = bytes(0x61, 0xe9, 0x62);
    const result = decodeTextBuffer(buf);
    expect(result.encoding).toBe('windows-1252');
    expect(result.text).toBe('aéb');
    expect(result.bomStripped).toBe(false);
  });
});

describe('decodeWithCodepage', () => {
  it('decodes using the mapped label for a known codepage', () => {
    const buf = new Uint8Array([0x61, 0xe9, 0x62]);
    expect(decodeWithCodepage(buf, 1252)).toBe('aéb');
  });

  it('falls back to utf-8 for an unmapped or missing codepage', () => {
    const buf = new TextEncoder().encode('plain text');
    expect(decodeWithCodepage(buf, 99999)).toBe('plain text');
    expect(decodeWithCodepage(buf, undefined)).toBe('plain text');
  });
});
