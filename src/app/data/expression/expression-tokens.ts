import { CellValue } from '../models/column.model';

export type FunctionImpl = (args: CellValue[]) => CellValue;

export interface FunctionSpec {
  /** [min, max] argument count, inclusive. max = null means unbounded (e.g. CONCAT). */
  arity: [min: number, max: number | null];
  impl: FunctionImpl;
}

function toNumber(v: CellValue): number | null {
  if (v === null) return null;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const n = Number(v);
  return Number.isNaN(n) ? null : n;
}

function toText(v: CellValue): string | null {
  if (v === null) return null;
  return String(v);
}

export function isTruthy(v: CellValue): boolean {
  if (v === null) return false;
  if (typeof v === 'string') return v.length > 0;
  return Boolean(v);
}

/**
 * The complete whitelisted function set for derive-step expressions. Every function here
 * receives already-validated arity; implementations still guard against null (missing
 * values) explicitly rather than throwing, so one missing cell doesn't crash the whole
 * expression evaluation for a row.
 */
export const FUNCTION_TABLE: Record<string, FunctionSpec> = {
  CONCAT: {
    arity: [1, null],
    // Nulls become '' here (not propagated) so one missing column doesn't blank the whole result.
    impl: (args) => args.map((a) => toText(a) ?? '').join('')
  },
  UPPER: { arity: [1, 1], impl: ([a]) => toText(a)?.toUpperCase() ?? null },
  LOWER: { arity: [1, 1], impl: ([a]) => toText(a)?.toLowerCase() ?? null },
  TRIM: { arity: [1, 1], impl: ([a]) => toText(a)?.trim() ?? null },
  LEN: { arity: [1, 1], impl: ([a]) => toText(a)?.length ?? null },
  ROUND: {
    arity: [1, 2],
    impl: ([a, digitsArg]) => {
      const n = toNumber(a);
      if (n === null) return null;
      const digits = digitsArg === undefined ? 0 : (toNumber(digitsArg) ?? 0);
      const factor = 10 ** digits;
      return Math.round(n * factor) / factor;
    }
  },
  ABS: { arity: [1, 1], impl: ([a]) => (toNumber(a) === null ? null : Math.abs(toNumber(a)!)) },
  IF: {
    arity: [3, 3],
    impl: ([cond, thenVal, elseVal]) => (isTruthy(cond) ? thenVal : elseVal)
  },
  // 1-indexed (spreadsheet convention, not 0-indexed) — this whitelist is aimed at
  // non-programmers picking functions from the autocomplete, not developers.
  LEFT: {
    arity: [2, 2],
    impl: ([a, nArg]) => {
      const text = toText(a);
      const n = toNumber(nArg);
      if (text === null || n === null) return null;
      return text.slice(0, Math.max(0, Math.trunc(n)));
    }
  },
  RIGHT: {
    arity: [2, 2],
    impl: ([a, nArg]) => {
      const text = toText(a);
      const n = toNumber(nArg);
      if (text === null || n === null) return null;
      const len = Math.max(0, Math.trunc(n));
      return len === 0 ? '' : text.slice(-len);
    }
  },
  MID: {
    arity: [3, 3],
    impl: ([a, startArg, lenArg]) => {
      const text = toText(a);
      const start = toNumber(startArg);
      const len = toNumber(lenArg);
      if (text === null || start === null || len === null) return null;
      const startIdx = Math.max(0, Math.trunc(start) - 1);
      return text.slice(startIdx, startIdx + Math.max(0, Math.trunc(len)));
    }
  },
  SPLIT: {
    arity: [3, 3],
    // Literal substring delimiter, not a regex — keeps this predictable and safe.
    impl: ([a, delimArg, indexArg]) => {
      const text = toText(a);
      const delim = toText(delimArg);
      const index = toNumber(indexArg);
      if (text === null || delim === null || index === null) return null;
      const parts = delim === '' ? [text] : text.split(delim);
      const i = Math.trunc(index) - 1;
      return i >= 0 && i < parts.length ? parts[i] : null;
    }
  }
};

export const FUNCTION_NAMES = Object.keys(FUNCTION_TABLE);

export const BINARY_OPERATOR_WHITELIST = new Set(['+', '-', '*', '/', '%', '^', '==', '!=', '<', '<=', '>', '>=']);
export const LOGICAL_OPERATOR_WHITELIST = new Set(['&&', '||']);
export const UNARY_OPERATOR_WHITELIST = new Set(['-', '!']);

/**
 * The only jsep node types this evaluator will accept. Note jsep-core has no separate
 * LogicalExpression node type the way ESTree/Babel do — && and || arrive as BinaryExpression
 * nodes too, distinguished only by `operator`, so the evaluator special-cases those operators
 * for short-circuit evaluation rather than expecting a distinct node type.
 *
 * jsep-core (unplugged) can also produce MemberExpression, ThisExpression, ArrayExpression
 * and SequenceExpression — those are deliberately absent here and rejected by the validator,
 * closing off any path to property/member access (e.g. "".constructor) even though jsep
 * itself has no eval.
 */
export const ALLOWED_NODE_TYPES = new Set([
  'Literal',
  'Identifier',
  'UnaryExpression',
  'BinaryExpression',
  'ConditionalExpression',
  'CallExpression'
]);
