export interface DecodedText {
  text: string;
  /** The TextDecoder label actually used. */
  encoding: string;
  /** True when a byte-order-mark was found and stripped from the decoded text. */
  bomStripped: boolean;
}

/**
 * Decodes a text file's raw bytes without assuming UTF-8 the way `File.text()` does (which
 * silently replaces anything that isn't valid UTF-8 with U+FFFD rather than reporting it).
 * BOM-sniffs UTF-8/UTF-16LE/UTF-16BE first; with no BOM, tries strict UTF-8 and falls back to
 * windows-1252 (the common case for CSV/TSV exported by older Windows tools) since that codec
 * accepts any byte sequence and so never throws.
 */
export function decodeTextBuffer(buffer: ArrayBuffer): DecodedText {
  const bytes = new Uint8Array(buffer);

  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { text: new TextDecoder('utf-8').decode(bytes.subarray(3)), encoding: 'utf-8', bomStripped: true };
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { text: new TextDecoder('utf-16le').decode(bytes.subarray(2)), encoding: 'utf-16le', bomStripped: true };
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return { text: new TextDecoder('utf-16be').decode(bytes.subarray(2)), encoding: 'utf-16be', bomStripped: true };
  }

  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'utf-8', bomStripped: false };
  } catch {
    return { text: new TextDecoder('windows-1252').decode(bytes), encoding: 'windows-1252', bomStripped: false };
  }
}

/** Maps a numeric SPSS/SAS/Stata codepage identifier to a `TextDecoder`-recognized label,
 *  since those binary formats declare their own encoding rather than defaulting to UTF-8. */
const CODEPAGE_LABELS: Record<number, string> = {
  1: 'utf-8',
  2: 'windows-1252',
  65001: 'utf-8',
  28591: 'iso-8859-1',
  1252: 'windows-1252',
  1250: 'windows-1250',
  1251: 'windows-1251',
  1253: 'windows-1253',
  1254: 'windows-1254',
  1255: 'windows-1255',
  1256: 'windows-1256',
  932: 'shift_jis',
  936: 'gbk',
  949: 'euc-kr',
  950: 'big5'
};

/** Decodes bytes using a declared codepage number, falling back to UTF-8 for an unrecognized
 *  or absent codepage rather than throwing — a file whose declared codepage we don't map yet
 *  should still load, just with best-effort text. */
export function decodeWithCodepage(bytes: Uint8Array, codepage: number | undefined): string {
  const label = (codepage !== undefined && CODEPAGE_LABELS[codepage]) || 'utf-8';
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}
