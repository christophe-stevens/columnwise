import { inflate } from 'pako';
import { decodeWithCodepage } from './encoding-detector';

export interface SavParseResult {
  header: string[];
  rows: string[][];
  labels: Record<string, string>;
}

type Missing =
  | { kind: 'none' }
  | { kind: 'discreteNumeric'; values: number[] }
  | { kind: 'discreteString'; values: string[] }
  | { kind: 'range'; low: number; high: number }
  | { kind: 'rangeAndDiscrete'; low: number; high: number; discrete: number };

/** One dictionary VARIABLE record as encountered on disk, before very-long-string segments
 *  are merged into their logical variable (see SAV_RECORD_SUBTYPE_VERY_LONG_STR handling). */
interface DictEntry {
  isString: boolean;
  /** Character count this *entry's own* string segment holds (<=255); 0 for numeric. Overridden
   *  for a multi-segment variable's first entry once the VERY_LONG_STR record is parsed. */
  charLength: number;
  /** 8-byte case-data elements this entry alone consumes (1 + any continuation records). */
  elementCount: number;
  /** 0-based element offset where this entry's data begins in a case row. */
  offset: number;
  shortName: string;
  longName: string;
  label: string;
  missing: Missing;
  /** SPSS print-format type code (e.g. 20=DATE, 21=TIME, 22=DATETIME) — SPSS stores these as
   *  plain seconds-since-1582-10-14 (date/datetime) or seconds-of-day (time) and relies
   *  entirely on this format to give the number date/time meaning. */
  formatType: number;
}

type SpssTemporalKind = 'date' | 'datetime' | 'time' | null;

/** SPSS's numeric date/datetime values are seconds since the start of the Gregorian
 *  calendar, 1582-10-14 — not the Unix epoch and not SAS's 1960-01-01. */
const SPSS_EPOCH_MS = Date.UTC(1582, 9, 14);

function spssTemporalKind(formatType: number): SpssTemporalKind {
  if (formatType === 22 || formatType === 41) return 'datetime'; // DATETIME, YMDHMS
  if (formatType === 20 || formatType === 23 || formatType === 24 || formatType === 38 || formatType === 39) return 'date'; // DATE/ADATE/JDATE/EDATE/SDATE
  if (formatType === 21) return 'time'; // TIME
  return null;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function formatSpssTemporal(seconds: number, kind: 'date' | 'datetime' | 'time'): string {
  if (kind === 'time') {
    const total = Math.round(seconds);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
  }

  const d = new Date(SPSS_EPOCH_MS + Math.round(seconds) * 1000);
  const datePart = `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  if (kind === 'date') return datePart;
  return `${datePart} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`;
}

/** A visible column — one or more consecutive DictEntry records merged (for very-long strings). */
interface Variable {
  entry: DictEntry;
  segmentCount: number;
  valueLabels: Map<string, string>;
}

const HEADER_LEN = 176;

/**
 * Parses an SPSS .sav (and, after zlib block decompression, .zsav) file entirely from an
 * in-memory ArrayBuffer. Ported from the record layout documented by PSPP and cross-checked
 * against the ReadStat C library's sav reader (MIT-licensed reference, not compiled/linked —
 * this is an independent TypeScript implementation).
 */
export function parseSav(buffer: ArrayBuffer): SavParseResult {
  const bytes = new Uint8Array(buffer);
  const recType = latin1(bytes.subarray(0, 4));
  if (recType !== '$FL2' && recType !== '$FL3') {
    throw new Error('Not a recognized SPSS .sav/.zsav file (missing $FL2/$FL3 header).');
  }

  // Endianness: layout_code (offset 64) is always 2 or 3 on a well-formed file.
  const probe = new DataView(bytes.buffer, bytes.byteOffset + 64, 4);
  const little = probe.getInt32(0, true) === 2 || probe.getInt32(0, true) === 3;
  const le = little;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const compressionCode = view.getInt32(72, le);
  const bias = view.getFloat64(84, le);

  let pos = HEADER_LEN;
  const entries: DictEntry[] = [];
  let elementOffset = 0;
  let encoding = 'windows-1252';
  let missingDoubleBits = 0xffefffffffffffffn;
  const longNameOverrides: Record<string, string> = {};
  const veryLongStringOverrides: Record<string, number> = {};
  const labelSetsByOffset = new Map<number, Map<string, string>>();
  const longStringLabelsByName = new Map<string, Map<string, string>>();

  while (true) {
    const recordType = view.getInt32(pos, le);
    pos += 4;

    if (recordType === 2) {
      // VARIABLE record (28 bytes: type, has_var_label, n_missing_values, print, write, name[8]).
      const type = view.getInt32(pos, le);
      const hasLabel = view.getInt32(pos + 4, le);
      const rawNMissing = view.getInt32(pos + 8, le);
      const printFormat = view.getInt32(pos + 12, le);
      const formatType = (printFormat >>> 16) & 0xff;
      const name = latin1(bytes.subarray(pos + 20, pos + 28)).trim();
      pos += 28;

      if (type < 0) {
        // Continuation of the previous real variable's string storage.
        const prev = entries[entries.length - 1];
        if (prev) prev.elementCount++;
        elementOffset++;
        continue;
      }

      let label = '';
      if (hasLabel) {
        const labelLen = view.getUint32(pos, le);
        pos += 4;
        const capacity = Math.ceil(labelLen / 4) * 4;
        label = latin1(bytes.subarray(pos, pos + labelLen));
        pos += capacity;
      }

      let missing: Missing = { kind: 'none' };
      if (rawNMissing !== 0) {
        const isString = type > 0;
        const count = Math.abs(rawNMissing);
        const hasRange = rawNMissing < 0;
        if (isString) {
          const values: string[] = [];
          for (let i = 0; i < count; i++) {
            values.push(latin1(bytes.subarray(pos, pos + 8)).replace(/\s+$/, ''));
            pos += 8;
          }
          missing = { kind: 'discreteString', values };
        } else if (hasRange && count === 2) {
          const low = view.getFloat64(pos, le);
          const high = view.getFloat64(pos + 8, le);
          pos += 16;
          missing = { kind: 'range', low, high };
        } else if (hasRange && count === 3) {
          const low = view.getFloat64(pos, le);
          const high = view.getFloat64(pos + 8, le);
          const discrete = view.getFloat64(pos + 16, le);
          pos += 24;
          missing = { kind: 'rangeAndDiscrete', low, high, discrete };
        } else {
          const values: number[] = [];
          for (let i = 0; i < count; i++) {
            values.push(view.getFloat64(pos, le));
            pos += 8;
          }
          missing = { kind: 'discreteNumeric', values };
        }
      }

      entries.push({
        isString: type > 0,
        charLength: type > 0 ? type : 0,
        elementCount: 1,
        offset: elementOffset,
        shortName: name,
        longName: name,
        label,
        missing,
        formatType
      });
      elementOffset++;
    } else if (recordType === 3) {
      // VALUE_LABEL record, followed by a paired type-4 record naming the variables it applies to.
      const labelCount = view.getUint32(pos, le);
      pos += 4;
      const rawPairs: { raw: Uint8Array; label: string }[] = [];
      for (let i = 0; i < labelCount; i++) {
        const raw = bytes.subarray(pos, pos + 8);
        pos += 8;
        const unpaddedLen = bytes[pos];
        pos += 1;
        const paddedLen = Math.floor((unpaddedLen + 8) / 8) * 8 - 1;
        const label = decodeWithCodepage(bytes.subarray(pos, pos + unpaddedLen), undefined);
        pos += paddedLen;
        rawPairs.push({ raw, label });
      }

      const pairedType = view.getInt32(pos, le);
      pos += 4;
      if (pairedType !== 4) throw new Error('Malformed value-label record (missing paired variable list).');
      const varCount = view.getUint32(pos, le);
      pos += 4;
      const offsets: number[] = [];
      for (let i = 0; i < varCount; i++) {
        offsets.push(view.getUint32(pos, le) - 1);
        pos += 4;
      }

      // The variable(s) this set applies to tell us whether raw_value is a double or an
      // 8-byte string — resolved now that we know which entries these offsets refer to.
      const targetEntry = entries.find((e) => e.offset === offsets[0]);
      const isNumeric = targetEntry ? !targetEntry.isString : true;
      const map = new Map<string, string>();
      for (const { raw, label } of rawPairs) {
        const key = isNumeric ? String(new DataView(raw.buffer, raw.byteOffset, 8).getFloat64(0, le)) : latin1(raw).replace(/\s+$/, '');
        map.set(key, label);
      }
      for (const offset of offsets) labelSetsByOffset.set(offset, map);
    } else if (recordType === 6) {
      // DOCUMENT record: n_lines * 80-byte free-text lines, not needed downstream.
      const nLines = view.getUint32(pos, le);
      pos += 4 + nLines * 80;
    } else if (recordType === 7) {
      // "Has data" extension record: subtype, size, count, then size*count bytes.
      const subtype = view.getUint32(pos, le);
      const size = view.getUint32(pos + 4, le);
      const count = view.getUint32(pos + 8, le);
      pos += 12;
      const dataLen = size * count;
      const data = bytes.subarray(pos, pos + dataLen);

      if (subtype === 3 && dataLen === 32) {
        // Machine integer info: character_code is the 8th int32. Stored as a numeric string
        // so decode() below knows to route it through decodeWithCodepage() rather than
        // treating it as an explicit charset name (as subtype 20 below provides directly).
        const charCode = new DataView(data.buffer, data.byteOffset + 28, 4).getInt32(0, le);
        encoding = String(charCode);
      } else if (subtype === 4 && dataLen === 24) {
        missingDoubleBits = new DataView(data.buffer, data.byteOffset, 8).getBigUint64(0, le);
      } else if (subtype === 13) {
        Object.assign(longNameOverrides, parseKeyValueText(latin1(data)));
      } else if (subtype === 14) {
        const kv = parseKeyValueText(latin1(data));
        for (const [k, v] of Object.entries(kv)) veryLongStringOverrides[k] = parseInt(v, 10);
      } else if (subtype === 20) {
        const name = latin1(data).trim();
        if (name) encoding = name;
      } else if (subtype === 21) {
        parseLongStringValueLabels(data, le, longStringLabelsByName);
      }
      // Other subtypes (product info, var-display, data-file/variable attrs, long-string
      // missing values, ...) aren't needed for the Table model — their bytes are simply
      // skipped by advancing `pos` below regardless of which branch ran.
      pos += dataLen;
    } else if (recordType === 999) {
      pos += 4; // filler
      break;
    } else {
      throw new Error(`Unrecognized SPSS dictionary record type ${recordType} at byte ${pos - 4}.`);
    }
  }

  // Apply long-name overrides (subtype 13) before merging very-long-string segments, since
  // the override map is keyed by the short name recorded in the VARIABLE record above.
  for (const entry of entries) {
    const longName = longNameOverrides[entry.shortName];
    if (longName) entry.longName = longName;
  }
  for (const entry of entries) {
    const override = veryLongStringOverrides[entry.shortName];
    if (override !== undefined) entry.charLength = override;
  }

  const variables: Variable[] = [];
  for (let i = 0; i < entries.length; ) {
    const entry = entries[i];
    const segmentCount = entry.isString ? Math.max(1, Math.ceil(entry.charLength / 252)) : 1;
    const valueLabels = labelSetsByOffset.get(entry.offset) ?? longStringLabelsByName.get(entry.longName) ?? new Map();
    variables.push({ entry, segmentCount, valueLabels });
    i += segmentCount;
  }

  const header = variables.map((v) => decode(v.entry.longName, encoding));
  const labels: Record<string, string> = {};
  for (const v of variables) {
    const decoded = decode(v.entry.label, encoding);
    if (decoded) labels[decode(v.entry.longName, encoding)] = decoded;
  }

  const rowElementCount = elementOffset;
  const caseBytes = extractCaseBytes(bytes, pos, compressionCode, bias, missingDoubleBits, le);

  const rows: string[][] = [];
  const rowByteLength = rowElementCount * 8;
  for (let rowStart = 0; rowStart + rowByteLength <= caseBytes.length; rowStart += rowByteLength) {
    rows.push(decodeRow(caseBytes, rowStart, entries, variables, le, missingDoubleBits, encoding));
  }

  return { header, rows, labels };
}

function decodeRow(
  caseBytes: Uint8Array,
  rowStart: number,
  entries: DictEntry[],
  variables: Variable[],
  le: boolean,
  missingDoubleBits: bigint,
  encoding: string
): string[] {
  const cells: string[] = [];
  let entryIndex = 0;

  for (const variable of variables) {
    const { entry, segmentCount } = variable;

    if (!entry.isString) {
      const byteOffset = rowStart + entry.offset * 8;
      const view = new DataView(caseBytes.buffer, caseBytes.byteOffset + byteOffset, 8);
      const raw = view.getFloat64(0, le);
      const bits = view.getBigUint64(0, le);
      cells.push(formatNumericCell(raw, bits, entry.missing, variable.valueLabels, missingDoubleBits, entry.formatType));
      entryIndex += 1;
      continue;
    }

    let raw = '';
    for (let s = 0; s < segmentCount; s++) {
      const segEntry = entries[entryIndex + s];
      const byteOffset = rowStart + segEntry.offset * 8;
      // Every non-final segment of a very-long-string variable reserves its very last byte
      // (a padding byte, not real content) — only the final segment's bytes are taken in full.
      const isLast = s === segmentCount - 1;
      const takeLen = segEntry.elementCount * 8 - (isLast ? 0 : 1);
      raw += latin1(caseBytes.subarray(byteOffset, byteOffset + takeLen));
    }
    entryIndex += segmentCount;
    cells.push(formatStringCell(raw, entry.missing, variable.valueLabels, encoding));
  }

  return cells;
}

function formatNumericCell(
  value: number,
  bits: bigint,
  missing: Missing,
  valueLabels: Map<string, string>,
  missingDoubleBits: bigint,
  formatType: number
): string {
  const label = valueLabels.get(String(value));
  if (label !== undefined) return label;

  if (bits === missingDoubleBits || Number.isNaN(value)) return '';
  if (missing.kind === 'discreteNumeric' && missing.values.includes(value)) return '';
  if (missing.kind === 'range' && value >= missing.low && value <= missing.high) return '';
  if (missing.kind === 'rangeAndDiscrete' && ((value >= missing.low && value <= missing.high) || value === missing.discrete)) return '';

  const temporalKind = spssTemporalKind(formatType);
  if (temporalKind) return formatSpssTemporal(value, temporalKind);

  return String(Number(value.toPrecision(15)));
}

function formatStringCell(raw: string, missing: Missing, valueLabels: Map<string, string>, encoding: string): string {
  const trimmed = raw.replace(/[\s\0]+$/, '');
  const label = valueLabels.get(trimmed);
  if (label !== undefined) return label;
  if (missing.kind === 'discreteString' && missing.values.includes(trimmed)) return '';

  return decode(trimmed, encoding);
}

/** Decompresses case data (regular $FL2 RLE, or $FL3's zlib-block-wrapped RLE) into one flat
 *  byte buffer of consecutive fixed-width rows; returns the raw bytes unchanged if the file
 *  isn't compressed at all. */
function extractCaseBytes(bytes: Uint8Array, pos: number, compressionCode: number, bias: number, missingDoubleBits: bigint, le: boolean): Uint8Array {
  if (compressionCode === 0) return bytes.subarray(pos);

  let rleStream: Uint8Array;
  if (compressionCode === 2) {
    rleStream = inflateZsavBlocks(bytes, pos, le);
  } else {
    rleStream = bytes.subarray(pos);
  }

  return runLengthDecode(rleStream, bias, missingDoubleBits, le);
}

function inflateZsavBlocks(bytes: Uint8Array, pos: number, le: boolean): Uint8Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const ztrailerOfs = Number(view.getBigUint64(pos + 8, le));
  const ztrailerLen = Number(view.getBigUint64(pos + 16, le));
  const nBlocks = (ztrailerLen - 24) / 24;

  let trailerPos = ztrailerOfs + 24; // skip bias/zero/block_size/n_blocks
  const chunks: Uint8Array[] = [];
  for (let i = 0; i < nBlocks; i++) {
    const compressedOfs = Number(view.getBigUint64(trailerPos + 8, le));
    const compressedSize = Number(view.getUint32(trailerPos + 20, le));
    trailerPos += 24;
    chunks.push(inflate(bytes.subarray(compressedOfs, compressedOfs + compressedSize)));
  }

  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
}

/** Decodes SPSS's row-oriented byte-code RLE scheme shared by $FL2 compressed files and
 *  (after zlib-inflating each block) $FL3 zsav files: an 8-byte control chunk, each byte
 *  either a no-op, an end-of-data sentinel, "read 8 raw bytes", "8 spaces", "system-missing",
 *  or a small integer offset by `bias`. */
function runLengthDecode(stream: Uint8Array, bias: number, missingDoubleBits: bigint, le: boolean): Uint8Array {
  const out: number[] = [];
  let pos = 0;
  const missingBytes = new Uint8Array(8);
  new DataView(missingBytes.buffer).setBigUint64(0, missingDoubleBits, le);

  outer: while (pos + 8 <= stream.length) {
    const control = stream.subarray(pos, pos + 8);
    pos += 8;
    for (let i = 0; i < 8; i++) {
      const code = control[i];
      if (code === 0) continue;
      if (code === 252) break outer;
      if (code === 253) {
        if (pos + 8 > stream.length) break outer;
        for (let b = 0; b < 8; b++) out.push(stream[pos + b]);
        pos += 8;
      } else if (code === 254) {
        for (let b = 0; b < 8; b++) out.push(0x20);
      } else if (code === 255) {
        for (let b = 0; b < 8; b++) out.push(missingBytes[b]);
      } else {
        const fp = code - bias;
        const buf = new ArrayBuffer(8);
        new DataView(buf).setFloat64(0, fp, le);
        const view = new Uint8Array(buf);
        for (let b = 0; b < 8; b++) out.push(view[b]);
      }
    }
  }

  return new Uint8Array(out);
}

/** Parses SPSS's "SHORTNAME=value\tSHORTNAME2=value2\t..." key=value text records (used for
 *  both long variable names and very-long-string widths). */
function parseKeyValueText(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const pair of text.split('\t')) {
    const eq = pair.indexOf('=');
    if (eq === -1) continue;
    const key = pair.slice(0, eq).replace(/\0+$/, '').trim();
    const value = pair.slice(eq + 1).replace(/\0+$/, '').trim();
    if (key) result[key] = value;
  }
  return result;
}

function parseLongStringValueLabels(data: Uint8Array, le: boolean, out: Map<string, Map<string, string>>): void {
  let pos = 0;
  const view = new DataView(data.buffer, data.byteOffset, data.length);
  while (pos < data.length) {
    const nameLen = view.getUint32(pos, le);
    pos += 4;
    const name = latin1(data.subarray(pos, pos + nameLen));
    pos += nameLen;
    pos += 4; // string width, not needed
    const labelCount = view.getUint32(pos, le);
    pos += 4;

    const map = new Map<string, string>();
    for (let i = 0; i < labelCount; i++) {
      const valueLen = view.getUint32(pos, le);
      pos += 4;
      const value = latin1(data.subarray(pos, pos + valueLen)).replace(/\s+$/, '');
      pos += valueLen;
      const labelLen = view.getUint32(pos, le);
      pos += 4;
      const label = latin1(data.subarray(pos, pos + labelLen));
      pos += labelLen;
      map.set(value, label);
    }
    out.set(name, map);
  }
}

function decode(text: string, encoding: string): string {
  if (!text) return text;
  const bytes = Uint8Array.from(text, (c) => c.charCodeAt(0) & 0xff);
  const numeric = Number(encoding);
  if (!Number.isNaN(numeric)) return decodeWithCodepage(bytes, numeric).trim();
  try {
    return new TextDecoder(encoding.toLowerCase()).decode(bytes).trim();
  } catch {
    return decodeWithCodepage(bytes, undefined).trim();
  }
}

function latin1(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return s;
}
