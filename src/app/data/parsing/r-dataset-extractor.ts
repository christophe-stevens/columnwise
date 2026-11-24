import { decodeRChar } from './r-serialization-parser';
import { RObject, RRealValue, RType } from './r-value';

/** A stable string key for a parsed numeric cell, used to match a haven::labelled column's
 *  `labels` attribute against actual data values. Plain numbers and distinct tagged-NA
 *  values (see RTaggedNA) must map to different keys — unlike a plain JS Map<number, ...>,
 *  which collapses every NaN (so two different tags would otherwise overwrite each other). */
function realKey(v: RRealValue): string | null {
  if (v === null) return null;
  if (typeof v === 'object') return `tag:${v.tag}`;
  return `num:${v}`;
}

const UNIX_EPOCH_MS = Date.UTC(1970, 0, 1);

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function formatRTemporal(value: number, kind: 'date' | 'datetime' | 'time'): string {
  if (kind === 'time') {
    const total = Math.round(value);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
  }
  const ms = UNIX_EPOCH_MS + (kind === 'date' ? value * 86400000 : Math.round(value) * 1000);
  const d = new Date(ms);
  const datePart = `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  return kind === 'date' ? datePart : `${datePart} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`;
}

export interface RTableCandidate {
  name: string;
  header: string[];
  rows: string[][];
}

/**
 * Finds data.frame/data.table/matrix objects in a parsed R object, following the "root of
 * the file, not embedded within other objects" rule: a root object that is itself one of
 * those becomes one candidate; a root object that is an unclassed container (.RData's named
 * workspace bindings, or a .rds whose root is a plain list) has its *direct* children
 * checked the same way — one level of unwrapping, not a recursive search. Anything else
 * (including deeper nesting) is skipped.
 */
export function extractTableCandidates(root: RObject, encoding: string, rootName: string): RTableCandidate[] {
  const direct = tryExtractTable(root, encoding, rootName);
  if (direct) return [direct];

  const children = listDirectChildren(root);
  if (!children) return [];

  const candidates: RTableCandidate[] = [];
  children.forEach(({ name, value }, i) => {
    const candidate = tryExtractTable(value, encoding, name ?? `Table ${i + 1}`);
    if (candidate) candidates.push(candidate);
  });
  return candidates;
}

/** Returns this object's direct children with their names, if it's an unclassed container —
 *  either a plain list (VECSXP with no recognized class) or a pairlist (as save() writes for
 *  multiple top-level bindings). Returns null for anything else (so it's left alone, not
 *  recursed into further). */
function listDirectChildren(obj: RObject): { name: string | null; value: RObject }[] | null {
  if (obj.info.type === RType.Vec && !classNames(obj).length) {
    const names = getNames(obj);
    return (obj.value as RObject[]).map((v, i) => ({ name: names?.[i] ?? null, value: v }));
  }
  if (obj.info.type === RType.List) {
    const out: { name: string | null; value: RObject }[] = [];
    let node: RObject | null = obj;
    while (node && node.info.type === RType.List) {
      const [car] = node.value as [RObject, RObject];
      const name = node.tag ? symbolName(node.tag) : null;
      out.push({ name, value: car });
      node = (node.value as [RObject, RObject])[1];
      if (node.info.type === RType.Ref) node = node.referencedObject;
    }
    return out;
  }
  return null;
}

function tryExtractTable(obj: RObject, encoding: string, fallbackName: string): RTableCandidate | null {
  const classes = classNames(obj);
  if (classes.includes('data.frame')) return extractDataFrame(obj, encoding, fallbackName);
  if (isPlainMatrix(obj)) return extractMatrix(obj, encoding, fallbackName);
  return null;
}

function extractDataFrame(obj: RObject, encoding: string, name: string): RTableCandidate {
  const columns = obj.value as RObject[];
  const names = getNames(obj) ?? columns.map((_, i) => `V${i + 1}`);
  const columnCells = columns.map((col) => columnToText(col, encoding));
  const rowCount = Math.max(0, ...columnCells.map((c) => c.length));

  const rows: string[][] = [];
  for (let r = 0; r < rowCount; r++) {
    rows.push(columnCells.map((cells) => cells[r] ?? ''));
  }
  return { name, header: names, rows };
}

function isPlainMatrix(obj: RObject): boolean {
  if (![RType.Lgl, RType.Int, RType.Real, RType.Str, RType.Cplx].includes(obj.info.type)) return false;
  const dim = getAttr(obj, 'dim');
  if (!dim || dim.info.type !== RType.Int) return false;
  const dims = dim.value as (number | null)[];
  return dims.length === 2;
}

function extractMatrix(obj: RObject, encoding: string, name: string): RTableCandidate {
  const dim = getAttr(obj, 'dim')!;
  const [nrow, ncol] = (dim.value as number[]).map(Number);
  const dimnames = getAttr(obj, 'dimnames');
  let colNames: string[] | null = null;
  if (dimnames && dimnames.info.type === RType.Vec) {
    const colNamesObj = (dimnames.value as RObject[])[1];
    if (colNamesObj.info.type === RType.Str) colNames = (colNamesObj.value as RObject[]).map((c) => decodeRChar(c, encoding) ?? '');
  }
  const header = colNames ?? Array.from({ length: ncol }, (_, i) => `V${i + 1}`);

  const flat = valueToText(obj, encoding);
  const rows: string[][] = [];
  for (let r = 0; r < nrow; r++) {
    const row: string[] = [];
    for (let c = 0; c < ncol; c++) row.push(flat[c * nrow + r] ?? '');
    rows.push(row);
  }
  return { name, header, rows };
}

/** Converts one data.frame column (possibly a factor or a haven::labelled vector) to text,
 *  resolving labels to their text up front — the same priority a value-labelled SPSS/Stata/
 *  SAS column already gets in this app's other loaders. */
function columnToText(col: RObject, encoding: string): string[] {
  const classes = classNames(col);

  // R stores Date/POSIXct/hms-difftime as plain numbers (days or seconds since the Unix
  // epoch, or seconds-of-day) and relies entirely on the class for meaning - same situation
  // as SAS/SPSS's own date formats, just with a different epoch/unit per class.
  if (classes.includes('Date') || classes.includes('POSIXct') || classes.includes('hms') || classes.includes('difftime')) {
    const kind = classes.includes('POSIXct') ? 'datetime' : classes.includes('Date') ? 'date' : 'time';
    const values = col.value as RRealValue[];
    return values.map((v) => (typeof v !== 'number' ? '' : formatRTemporal(v, kind)));
  }

  if (classes.includes('factor')) {
    const levels = getAttr(col, 'levels');
    const levelText = levels?.info.type === RType.Str ? (levels.value as RObject[]).map((c) => decodeRChar(c, encoding) ?? '') : [];
    const codes = col.value as RRealValue[];
    return codes.map((code) => (typeof code !== 'number' || code < 1 ? '' : levelText[code - 1] ?? ''));
  }

  if (classes.includes('haven_labelled')) {
    const labels = getAttr(col, 'labels');
    const labelMap = new Map<string, string>();
    if (labels && (labels.info.type === RType.Real || labels.info.type === RType.Int)) {
      const codes = labels.value as RRealValue[];
      const labelNames = getNames(labels) ?? [];
      codes.forEach((code, i) => {
        const key = realKey(code);
        if (key !== null && labelNames[i] !== undefined) labelMap.set(key, labelNames[i]);
      });
    }
    return valueToText(col, encoding, labelMap);
  }

  return valueToText(col, encoding);
}

function valueToText(obj: RObject, encoding: string, numericLabelMap?: Map<string, string>): string[] {
  switch (obj.info.type) {
    case RType.Lgl:
      return (obj.value as (boolean | null)[]).map((v) => (v === null ? '' : v ? 'TRUE' : 'FALSE'));
    case RType.Int:
    case RType.Real:
      return (obj.value as RRealValue[]).map((v) => {
        const label = numericLabelMap?.get(realKey(v) ?? '');
        if (label !== undefined) return label;
        if (v === null || typeof v !== 'number') return ''; // null, or an unlabelled tagged-NA
        return Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(15)));
      });
    case RType.Str:
      return (obj.value as RObject[]).map((c) => decodeRChar(c, encoding) ?? '');
    default:
      // Unsupported element type (list-column, complex, nested data.frame, ALTREP we
      // couldn't expand, ...) - degrade gracefully rather than failing the whole dataset.
      return [];
  }
}

function classNames(obj: RObject): string[] {
  const classAttr = getAttr(obj, 'class');
  if (!classAttr || classAttr.info.type !== RType.Str) return [];
  return (classAttr.value as RObject[]).map((c) => decodeRChar(c, 'utf-8') ?? '');
}

function getAttr(obj: RObject, name: string): RObject | null {
  let node = obj.attributes;
  while (node && node.info.type === RType.List) {
    const tagName = node.tag ? symbolName(node.tag) : null;
    if (tagName === name) return (node.value as [RObject, RObject])[0];
    node = (node.value as [RObject, RObject])[1];
    if (node.info.type === RType.Ref) node = node.referencedObject;
  }
  return null;
}

function getNames(obj: RObject): string[] | null {
  const namesAttr = getAttr(obj, 'names');
  if (!namesAttr || namesAttr.info.type !== RType.Str) return null;
  return (namesAttr.value as RObject[]).map((c) => decodeRChar(c, 'utf-8') ?? '');
}

function symbolName(sym: RObject): string | null {
  let resolved = sym;
  if (resolved.info.type === RType.Ref) resolved = resolved.referencedObject ?? resolved;
  if (resolved.info.type !== RType.Sym) return null;
  const char = resolved.value as RObject;
  return decodeRChar(char, 'utf-8');
}
