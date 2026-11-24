/**
 * A faithful (if partial) representation of R's internal SEXP object graph, used by
 * r-serialization-parser.ts. Mirrors the structure documented in R's own "Serialization
 * Format" notes and cross-checked against the MIT-licensed `rdata` Python package (not
 * copied/linked — an independent TypeScript implementation) rather than R's own GPL-licensed
 * C source, which this project cannot depend on or copy from.
 */
export enum RType {
  Nil = 0,
  Sym = 1,
  List = 2,
  Clo = 3,
  Env = 4,
  Prom = 5,
  Lang = 6,
  Special = 7,
  Builtin = 8,
  Char = 9,
  Lgl = 10,
  Int = 13,
  Real = 14,
  Cplx = 15,
  Str = 16,
  Vec = 19,
  Expr = 20,
  Extptr = 22,
  S4 = 25,
  Altrep = 238,
  BaseEnv = 241,
  EmptyEnv = 242,
  Namespace = 249,
  MissingArg = 251,
  GlobalEnv = 253,
  NilValue = 254,
  Ref = 255
}

/** CHARSXP encoding flags, packed into the low bits of the object's `gp` field. */
export enum CharFlags {
  HasHash = 1,
  Bytes = 1 << 1,
  Latin1 = 1 << 2,
  Utf8 = 1 << 3,
  Cached = 1 << 5,
  Ascii = 1 << 6
}

export interface RObjectInfo {
  type: RType;
  object: boolean;
  hasAttributes: boolean;
  hasTag: boolean;
  gp: number;
  reference: number;
}

export interface RObject {
  info: RObjectInfo;
  /** Shape depends on `info.type` — see r-serialization-parser.ts's parseObject(). */
  value: unknown;
  attributes: RObject | null;
  tag: RObject | null;
  referencedObject: RObject | null;
}

/** NA sentinel R uses on disk for INTSXP. */
export const R_INT_NA = -2147483648;

/** A "tagged" missing value — the mechanism `haven` (and SPSS/Stata-originated data more
 *  generally) uses to carry more than one distinct "kind of missing" (e.g. "Not measured"
 *  vs "Refused") through a plain numeric column, each with its own value label. */
export interface RTaggedNA {
  tag: number;
}

export type RRealValue = number | null | RTaggedNA;

/**
 * Classifies a REALSXP element's raw 64-bit pattern.
 *
 * R's NA_REAL is a NaN whose low 32 bits hold the payload 1954 (R's own `R_IsNA` macro
 * checks exactly this, nothing more) and whose "tag byte" (bits 32-39) is zero — the exact
 * value of the IEEE "quiet NaN" flag bit isn't guaranteed identical across the platform/
 * compiler that wrote the file, so it's ignored here rather than compared against one fixed
 * 64-bit constant. A nonzero tag byte is `haven`'s tagged-NA extension (the ASCII code of a
 * single letter, e.g. 'a'/'b' for ".a"/".b"-style special-missing values) — this is NOT the
 * same as a plain NA_REAL and must stay distinguishable, since more than one tag can appear
 * in the same column, each potentially with its own value label.
 */
export function classifyReal(bits: bigint, value: number): RRealValue {
  const exponent = (bits >> 52n) & 0x7ffn;
  if (exponent !== 0x7ffn || (bits & 0xfffffffffffffn) === 0n) return value; // not NaN
  if ((bits & 0xffffffffn) !== 0x7a2n) return value; // a NaN, but not one of R's/haven's sentinels

  const tag = Number((bits >> 32n) & 0xffn);
  return tag === 0 ? null : { tag };
}
