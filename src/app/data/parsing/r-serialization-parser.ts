import { inflate, ungzip } from 'pako';
import { CharFlags, R_INT_NA, RObject, RObjectInfo, RType, classifyReal } from './r-value';

export interface RParseResult {
  object: RObject;
  encoding: string;
}

/**
 * Parses R's native serialization format (the format behind .rds and .RData/.rda), XDR
 * variant (the default for saveRDS()/save()), after any gzip/bzip2/xz wrapper has been
 * removed. Ported from the structure documented in R's own "Serialization Format" notes,
 * cross-checked against the MIT-licensed `rdata` Python package (not copied/linked — this is
 * an independent TypeScript implementation; R's own C source is GPL-licensed and this project
 * does not depend on or copy from it).
 *
 * Scope: covers every SEXP type realistically found in a saved data.frame/data.table/matrix
 * or an .RData workspace of such objects (vectors, lists, pairlist attributes, factors via
 * class+levels, ALTREP's compact-sequence and "wrap" variants). Function/environment-related
 * types (closures, promises, bytecode, external pointers) are parsed structurally enough to
 * stay byte-aligned but their value is reported as unsupported — they don't occur in plain
 * saved data and R itself never serializes bytecode into a data file.
 */
export class RParser {
  private readonly view: DataView;
  private pos = 0;

  constructor(private readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  }

  private readInt32(): number {
    const v = this.view.getInt32(this.pos, false);
    this.pos += 4;
    return v;
  }

  private readDouble(): number {
    const v = this.view.getFloat64(this.pos, false);
    this.pos += 8;
    return v;
  }

  private readBytes(n: number): Uint8Array {
    const v = this.bytes.subarray(this.pos, this.pos + n);
    this.pos += n;
    return v;
  }

  parseAll(): RParseResult {
    const formatVersion = this.readInt32();
    this.readInt32(); // r_version (writer's own R version) - informational only
    this.readInt32(); // minimum_r_version - informational only
    if (formatVersion !== 2 && formatVersion !== 3) {
      throw new Error(`Unsupported R serialization format version ${formatVersion}.`);
    }

    let encoding = 'utf-8';
    if (formatVersion >= 3) {
      const len = this.readInt32();
      encoding = latin1(this.readBytes(len)).toLowerCase();
    }

    const object = this.parseObject([]);
    return { object, encoding };
  }

  private parseInfo(infoInt: number): RObjectInfo {
    const type = (infoInt & 0xff) as RType;
    if (type === RType.NilValue || type === RType.Ref) {
      return {
        type,
        object: false,
        hasAttributes: false,
        hasTag: false,
        gp: 0,
        reference: type === RType.Ref ? bits(infoInt, 8, 32) : 0
      };
    }
    return {
      type,
      object: bits(infoInt, 8, 9) !== 0,
      hasAttributes: bits(infoInt, 9, 10) !== 0,
      hasTag: bits(infoInt, 10, 11) !== 0,
      gp: bits(infoInt, 12, 28),
      reference: 0
    };
  }

  private parseVector<T>(readOne: () => T): T[] {
    const length = this.readLength();
    const out: T[] = new Array(length);
    for (let i = 0; i < length; i++) out[i] = readOne();
    return out;
  }

  /** Lengths >= 2^31-1 are written as -1 followed by upper/lower 32-bit halves; not realistic
   *  for a browser-loaded file (would need billions of rows), but parsed to stay in sync. */
  private readLength(): number {
    const first = this.readInt32();
    if (first !== -1) return first;
    const upper = this.readInt32();
    const lower = this.readInt32();
    return upper * 2 ** 32 + lower;
  }

  parseObject(refs: RObject[]): RObject {
    const infoInt = this.readInt32();
    const info = this.parseInfo(infoInt);

    let tag: RObject | null = null;
    let attributes: RObject | null = null;
    let tagRead = false;
    let attributesRead = false;
    let referencedObject: RObject | null = null;
    let value: unknown = null;
    let addToRefs = false;
    let stub: RObject | null = null;

    switch (info.type) {
      case RType.Nil:
      case RType.NilValue:
      case RType.BaseEnv:
      case RType.EmptyEnv:
      case RType.MissingArg:
      case RType.GlobalEnv:
        value = null;
        break;

      case RType.Sym:
        value = this.parseObject(refs);
        addToRefs = true;
        break;

      case RType.List:
      case RType.Lang: {
        if (info.hasAttributes) {
          attributes = this.parseObject(refs);
          attributesRead = true;
        }
        if (info.hasTag) {
          tag = this.parseObject(refs);
          tagRead = true;
        }
        const car = this.parseObject(refs);
        const cdr = this.parseObject(refs);
        value = [car, cdr];
        break;
      }

      case RType.Env: {
        stub = { info, value: null, attributes: null, tag: null, referencedObject: null };
        refs.push(stub);
        const locked = this.readInt32() !== 0;
        const enclosure = this.parseObject(refs);
        const frame = this.parseObject(refs);
        const hashTable = this.parseObject(refs);
        attributes = this.parseObject(refs);
        attributesRead = true;
        value = { locked, enclosure, frame, hashTable };
        break;
      }

      case RType.Special:
      case RType.Builtin: {
        const len = this.readLength();
        value = len > 0 ? latin1(this.readBytes(len)) : '';
        break;
      }

      case RType.Char: {
        // CHARSXP's length field uses -1 as a direct NA_STRING sentinel (no data follows) —
        // unlike every other vector type, where -1 instead means "the real length is a
        // 64-bit value in the next two ints" (readLength()'s long-vector escape).
        const len = this.readInt32();
        value = len === -1 ? null : this.readBytes(len);
        break;
      }

      case RType.Lgl: {
        value = this.parseVector(() => {
          const raw = this.readInt32();
          return raw === R_INT_NA ? null : raw !== 0;
        });
        break;
      }

      case RType.Int: {
        value = this.parseVector(() => {
          const raw = this.readInt32();
          return raw === R_INT_NA ? null : raw;
        });
        break;
      }

      case RType.Real: {
        value = this.parseVector(() => {
          const bitsVal = this.view.getBigUint64(this.pos, false);
          const v = this.view.getFloat64(this.pos, false);
          this.pos += 8;
          return classifyReal(bitsVal, v);
        });
        break;
      }

      case RType.Cplx: {
        value = this.parseVector(() => {
          const re = this.readDouble();
          const im = this.readDouble();
          return { re, im };
        });
        break;
      }

      case RType.Str:
      case RType.Vec:
      case RType.Expr:
        value = this.parseVector(() => this.parseObject(refs));
        break;

      case RType.Extptr: {
        stub = { info, value: null, attributes: null, tag: null, referencedObject: null };
        refs.push(stub);
        const protectedObj = this.parseObject(refs);
        const extptrTag = this.parseObject(refs);
        value = [protectedObj, extptrTag];
        break;
      }

      case RType.S4:
        value = null;
        break;

      case RType.Altrep: {
        const altrepInfo = this.parseObject(refs);
        const altrepState = this.parseObject(refs);
        const altrepAttr = this.parseObject(refs);
        value = expandAltrep(altrepInfo, altrepState);
        if (altrepAttr.info.type !== RType.NilValue) {
          attributes = altrepAttr;
          attributesRead = true;
        }
        break;
      }

      case RType.Namespace: {
        if (this.readInt32() !== 0) throw new Error('Malformed NAMESPACE record (expected a 0 placeholder).');
        value = this.parseVector(() => this.parseObject(refs));
        addToRefs = true;
        break;
      }

      case RType.Ref:
        referencedObject = refs[info.reference - 1] ?? null;
        value = null;
        break;

      default:
        throw new Error(`Unsupported R object type ${info.type} (function/bytecode/exotic types aren't expected in plain saved data).`);
    }

    if (info.hasTag && !tagRead) {
      tag = this.parseObject(refs);
    }
    if (info.hasAttributes && !attributesRead) {
      attributes = this.parseObject(refs);
    }

    const result: RObject = stub ?? { info, value, attributes, tag, referencedObject };
    if (stub) {
      stub.value = value;
      stub.attributes = attributes;
      stub.tag = tag;
      stub.referencedObject = referencedObject;
    }
    if (addToRefs) refs.push(result);
    return result;
  }
}

/** Decompresses a .rds/.RData buffer (gzip, the default for saveRDS()/save(); bzip2 and xz
 *  are also valid R save formats but far less common and not supported here) and parses it. */
export function parseRSerialization(buffer: ArrayBuffer): RParseResult {
  const bytes = new Uint8Array(buffer);
  let payload = bytes;

  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
    payload = ungzip(bytes);
  } else if (bytes.length >= 2 && bytes[0] === 0x78) {
    // zlib-wrapped (no gzip header) - R's save(..., compress = TRUE) on some platforms.
    payload = inflate(bytes);
  }

  // RDA/RDX files (produced by save(), as opposed to saveRDS()) carry a 5-byte text magic
  // ("RDX2\n"/"RDX3\n") before the same "X\n" format marker saveRDS() writes directly.
  let offset = 0;
  const prefix = latin1(payload.subarray(0, 5));
  if (prefix === 'RDX2\n' || prefix === 'RDX3\n') offset = 5;

  if (latin1(payload.subarray(offset, offset + 2)) !== 'X\n') {
    throw new Error('Not a recognized R serialization stream (expected the XDR "X\\n" format marker).');
  }

  const parser = new RParser(payload.subarray(offset + 2));
  return parser.parseAll();
}

function expandAltrep(info: RObject, state: RObject): unknown {
  const className = getAltrepClassName(info);
  if (className === 'compact_intseq' || className === 'compact_realseq') {
    const values = state.value as (number | null)[];
    const n = Number(values[0]);
    const start = Number(values[1]);
    const step = Number(values[2]);
    const out: number[] = new Array(n);
    for (let i = 0; i < n; i++) out[i] = start + i * step;
    return out;
  }
  if (className?.startsWith('wrap_')) {
    const wrapped = (state.value as RObject[])[0];
    return wrapped.value;
  }
  return { unsupportedAltrep: className ?? 'unknown' };
}

function getAltrepClassName(info: RObject): string | null {
  // `info` is a LIST (pairlist) whose CAR is a SYM, possibly behind a REF indirection.
  if (info.info.type !== RType.List || !Array.isArray(info.value)) return null;
  let classSym = (info.value as RObject[])[0];
  while (classSym.info.type === RType.Ref && classSym.referencedObject) classSym = classSym.referencedObject;
  if (classSym.info.type !== RType.Sym) return null;
  const char = classSym.value as RObject;
  if (char.info.type !== RType.Char || !(char.value instanceof Uint8Array)) return null;
  return latin1(char.value);
}

/** Decodes a CHARSXP's bytes per its own encoding flags, falling back to the file's declared
 *  default encoding (format v3) or UTF-8. */
export function decodeRChar(obj: RObject, defaultEncoding: string): string | null {
  if (obj.value === null) return null;
  const bytes = obj.value as Uint8Array;
  let encoding = defaultEncoding;
  if (obj.info.gp & CharFlags.Utf8) encoding = 'utf-8';
  else if (obj.info.gp & CharFlags.Latin1) encoding = 'latin1';
  else if (obj.info.gp & CharFlags.Ascii) encoding = 'ascii';
  else if (obj.info.gp & CharFlags.Bytes) return latin1(bytes);

  try {
    return new TextDecoder(encoding === 'ascii' ? 'utf-8' : encoding).decode(bytes);
  } catch {
    return latin1(bytes);
  }
}

function bits(data: number, start: number, stop: number): number {
  const count = stop - start;
  const mask = ((1 << count) - 1) << start;
  return (data & mask) >>> start;
}

function latin1(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return s;
}
