import { ibmHexFloatToNumber } from './ibm-float';

export interface XptParseResult {
  header: string[];
  rows: string[][];
  /** Variable label text, keyed by (possibly long-form, post-LABELV8/9) variable name. */
  labels: Record<string, string>;
}

interface XptVariable {
  type: 'numeric' | 'string';
  storageWidth: number;
  name: string;
  label: string;
  /** SAS display format name (e.g. "DATE9", "DATETIME19", "TIME8"), used to render a
   *  date/datetime/time-formatted numeric value as actual date text instead of a raw day/
   *  second count — SAS stores these as plain numbers and relies entirely on the format to
   *  give them meaning. Covers the common format families, not SAS's full format catalog. */
  format: string;
}

type SasTemporalKind = 'date' | 'datetime' | 'time' | null;

/** SAS day/second counts are relative to 1960-01-01, not the Unix epoch. */
const SAS_EPOCH_MS = Date.UTC(1960, 0, 1);

function sasTemporalKind(format: string): SasTemporalKind {
  const root = format.replace(/[0-9.]+$/, '').toUpperCase();
  if (root === 'DATETIME' || root === 'DATEAMPM') return 'datetime';
  if (root === 'DATE' || root === 'YYMMDD' || root === 'MMDDYY' || root === 'DDMMYY' || root === 'JULIAN') return 'date';
  if (root === 'TIME' || root === 'HHMM' || root === 'TOD') return 'time';
  return null;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function formatSasTemporal(value: number, kind: 'date' | 'datetime' | 'time'): string {
  if (kind === 'time') {
    const totalSeconds = Math.round(value);
    const h = Math.floor(totalSeconds / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    const s = totalSeconds % 60;
    return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
  }

  const ms = SAS_EPOCH_MS + (kind === 'date' ? value * 86400000 : Math.round(value) * 1000);
  const d = new Date(ms);
  const datePart = `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  if (kind === 'date') return datePart;
  return `${datePart} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`;
}

const LINE_LEN = 80;
const NAMESTR_LEN = 140;

/**
 * Parses a SAS XPORT (.xpt) file — formats V5/V6 and V8/V9 — entirely from an in-memory
 * ArrayBuffer. Ported from the byte layout documented in SAS's own TS-140 technical note
 * ("RECORD LAYOUT OF A SAS VERSION 5 OR 6 DATA SET IN SAS TRANSPORT (XPORT) FORMAT") and
 * cross-checked against the ReadStat C library's xport reader (MIT-licensed reference, not
 * linked/compiled — this is an independent TypeScript implementation).
 */
export function parseXpt(buffer: ArrayBuffer): XptParseResult {
  const bytes = new Uint8Array(buffer);
  let pos = 0;

  const readLine = (): Uint8Array => {
    if (pos + LINE_LEN > bytes.length) throw new Error('Unexpected end of file while reading a SAS XPORT header record.');
    const line = bytes.subarray(pos, pos + LINE_LEN);
    pos += LINE_LEN;
    return line;
  };

  const readHeaderRecord = (): { name: string; nums: number[] } => {
    const line = readLine();
    const name = latin1(line.subarray(20, 28)).trim();
    const nums: number[] = [];
    // Layout: 20-byte "HEADER RECORD*******" + 8-byte name + 20-byte "HEADER RECORD!!!!!!!"
    // + six 5-digit zero-padded numbers (48..78) + 2 trailing bytes = 80.
    for (let i = 0; i < 6; i++) {
      const field = latin1(line.subarray(48 + i * 5, 48 + (i + 1) * 5)).trim();
      nums.push(field === '' ? 0 : parseInt(field, 10) || 0);
    }
    return { name, nums };
  };

  const skipToNextLineBoundary = () => {
    if (pos % LINE_LEN !== 0) pos += LINE_LEN - (pos % LINE_LEN);
  };

  // 1. Library header record decides V5 ("LIBRARY") vs V8 ("LIBV8").
  const library = readHeaderRecord();
  let version: 5 | 8;
  if (library.name === 'LIBRARY') version = 5;
  else if (library.name === 'LIBV8') version = 8;
  else throw new Error('Not a recognized SAS XPORT file (missing LIBRARY/LIBV8 header record).');

  readLine(); // Real library header: free-text SAS/OS version line, not needed downstream.
  readLine(); // Timestamp record, not needed downstream.
  readHeaderRecord(); // MEMBER/MEMBV8
  readHeaderRecord(); // DSCRPTR/DSCPTV8
  readLine(); // Table name record.
  readLine(); // File label record.

  const namestrHeader = readHeaderRecord();
  const expectedNamestrName = version === 5 ? 'NAMESTR' : 'NAMSTV8';
  if (namestrHeader.name !== expectedNamestrName) {
    throw new Error(`Expected a ${expectedNamestrName} record; this file may be corrupted.`);
  }
  const varCount = namestrHeader.nums[1];

  const variables: XptVariable[] = [];
  for (let i = 0; i < varCount; i++) {
    if (pos + NAMESTR_LEN > bytes.length) throw new Error('Unexpected end of file while reading variable definitions.');
    const rec = bytes.subarray(pos, pos + NAMESTR_LEN);
    const view = new DataView(rec.buffer, rec.byteOffset, NAMESTR_LEN);
    pos += NAMESTR_LEN;

    const ntype = view.getUint16(0, false);
    const nlng = view.getUint16(4, false);
    const nname = latin1(rec.subarray(8, 16)).trim();
    const nlabel = decodeText(rec.subarray(16, 56)).trim();
    const nform = latin1(rec.subarray(56, 64)).trim();
    const longname = latin1(rec.subarray(88, 120)).trim();

    variables.push({
      type: ntype === 2 ? 'string' : 'numeric',
      storageWidth: nlng,
      name: (version === 8 && longname ? longname : nname) || `VAR${i + 1}`,
      label: nlabel,
      format: nform
    });
  }

  skipToNextLineBoundary();

  if (version === 5) {
    readHeaderRecord(); // OBS
  } else {
    const next = readHeaderRecord();
    if (next.name === 'LABELV8' || next.name === 'LABELV9') {
      pos = readVariableLabelOverrides(bytes, pos, next.name === 'LABELV9', next.nums[0], variables);
      skipToNextLineBoundary();
      readHeaderRecord(); // OBSV8
    }
    // else: next.name === 'OBSV8' already — nothing further to consume before data.
  }

  const rowLength = variables.reduce((sum, v) => sum + v.storageWidth, 0);
  const header = variables.map((v) => v.name);
  const labels: Record<string, string> = {};
  for (const v of variables) if (v.label) labels[v.name] = v.label;

  if (rowLength === 0) return { header, rows: [], labels };

  const rows: string[][] = [];
  let pendingBlankRows = 0;

  while (pos + rowLength <= bytes.length) {
    const row = bytes.subarray(pos, pos + rowLength);
    pos += rowLength;

    if (isAllSpaces(row)) {
      pendingBlankRows++;
      continue;
    }

    for (let i = 0; i < pendingBlankRows; i++) rows.push(decodeRow(new Uint8Array(rowLength).fill(0x20), variables));
    pendingBlankRows = 0;

    rows.push(decodeRow(row, variables));
  }
  // Trailing all-blank rows (file-length padding to an 80-byte multiple) are intentionally
  // dropped rather than flushed, matching SAS XPORT writers' own padding convention.

  return { header, rows, labels };
}

/** Reads the LABELV8/LABELV9 variable name+label override entries starting at `startPos`
 *  and returns the position immediately after them. */
function readVariableLabelOverrides(
  bytes: Uint8Array,
  startPos: number,
  isV9: boolean,
  labelCount: number,
  variables: XptVariable[]
): number {
  let pos = startPos;
  const fieldCount = isV9 ? 5 : 3;
  for (let i = 0; i < labelCount; i++) {
    const fields: number[] = [];
    for (let f = 0; f < fieldCount; f++) {
      fields.push(new DataView(bytes.buffer, bytes.byteOffset + pos + f * 2, 2).getUint16(0, false));
    }
    pos += fieldCount * 2;

    const [index, nameLen, labelLen, formatLen = 0, informatLen = 0] = fields;
    const name = latin1(bytes.subarray(pos, pos + nameLen)).trim();
    pos += nameLen;
    const label = decodeText(bytes.subarray(pos, pos + labelLen)).trim();
    pos += labelLen;
    pos += formatLen + informatLen; // Format/informat names, not needed downstream.

    const variable = variables[index - 1];
    if (variable) {
      if (name) variable.name = name;
      variable.label = label;
    }
  }
  return pos;
}

function decodeRow(row: Uint8Array, variables: XptVariable[]): string[] {
  const cells: string[] = [];
  let offset = 0;
  for (const variable of variables) {
    const slice = row.subarray(offset, offset + variable.storageWidth);
    offset += variable.storageWidth;

    if (variable.type === 'string') {
      cells.push(decodeText(slice).replace(/[\s\0]+$/, ''));
      continue;
    }

    cells.push(decodeNumericCell(slice, variable.format));
  }
  return cells;
}

function decodeNumericCell(slice: Uint8Array, format: string): string {
  const width = slice.length;
  if (width < 3 || width > 8) return '';

  const firstByte = slice[0];
  let restAreZero = true;
  for (let i = 1; i < width; i++) {
    if (slice[i] !== 0) {
      restAreZero = false;
      break;
    }
  }

  if (restAreZero && (firstByte === 0x2e || (firstByte >= 0x41 && firstByte <= 0x5a) || firstByte === 0x5f)) {
    return ''; // System-missing ('.') or a SAS special-missing tag (.A-.Z, ._) - both map to empty.
  }

  const full = new Uint8Array(8);
  full.set(slice);
  const value = ibmHexFloatToNumber(full);
  if (!Number.isFinite(value)) return String(value);

  const temporalKind = sasTemporalKind(format);
  if (temporalKind) return formatSasTemporal(value, temporalKind);

  // Binary floating point can't represent most decimal fractions exactly; round to 15
  // significant digits to drop representation noise (e.g. 24.699999999999999) while keeping
  // essentially all precision real statistical data needs.
  return String(Number(value.toPrecision(15)));
}

function isAllSpaces(bytes: Uint8Array): boolean {
  for (let i = 0; i < bytes.length; i++) if (bytes[i] !== 0x20) return false;
  return true;
}

function latin1(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return s;
}

/** XPORT has no declared-encoding field the way SPSS/Stata do, so free text (labels, string
 *  cell data) could be either plain ASCII, UTF-8 (increasingly the common case for modern
 *  SAS), or a legacy 8-bit codepage. Tries UTF-8 first and falls back to latin1 (which never
 *  throws) only when the bytes aren't valid UTF-8 — the same strategy encoding-detector.ts
 *  uses for CSV/TSV text. */
function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return latin1(bytes);
  }
}
