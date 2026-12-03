import { Injectable } from '@angular/core';
import { asPlainNumber } from '../engine/plain-number';
import jsep from 'jsep';
import { CellValue } from '../models/column.model';
import {
  ALLOWED_NODE_TYPES,
  BINARY_OPERATOR_WHITELIST,
  FUNCTION_TABLE,
  LOGICAL_OPERATOR_WHITELIST,
  UNARY_OPERATOR_WHITELIST,
  isTruthy
} from './expression-tokens';

// jsep's default precedence table treats '^' as bitwise XOR (precedence 4, lower than '*'/'/'
// at 10), so "weight / height ^ 2" would silently parse as "(weight / height) ^ 2" rather than
// "weight / (height ^ 2)" — wrong math with no error, exactly the kind of silent mistake this
// evaluator is built to avoid. Rebind '^' to bind tighter than '*'/'/' (same precedence as
// jsep's own '**', which this whitelist doesn't expose, favouring Excel's '^' convention for
// a non-programmer audience instead).
jsep.addBinaryOp('^', 11);

export class ExpressionValidationError extends Error {}

/** Opaque wrapper around a validated AST — construct only via ExpressionEvaluatorService.parse. */
export interface ParsedExpression {
  readonly ast: jsep.Expression;
}

/**
 * Parses derive-step expressions with jsep (AST-only, never evaluates on its own) and
 * evaluates them with a hand-written, exhaustively whitelisted interpreter. There is no
 * `eval`/`Function` anywhere in this file, and no code path can reach one: CallExpression
 * callees are required to be a bare Identifier (never a computed/member expression), so
 * there is no way to write an expression that resolves to `window`, `globalThis`, or any
 * constructor.
 */
@Injectable({ providedIn: 'root' })
export class ExpressionEvaluatorService {
  parse(exprText: string, availableColumns: string[]): ParsedExpression {
    let ast: jsep.Expression;
    try {
      ast = jsep(exprText);
    } catch (e) {
      throw new ExpressionValidationError(`Could not parse expression: ${(e as Error).message}`);
    }
    const columnSet = new Set(availableColumns.map((c) => c.toLowerCase()));
    assertSafeNode(ast, columnSet);
    return { ast };
  }

  evaluateRow(parsed: ParsedExpression, row: Record<string, CellValue>): CellValue {
    return evaluateNode(parsed.ast, row);
  }
}

// ---- Parse-time safety validation -----------------------------------------------------

function assertSafeNode(node: jsep.Expression, columnSet: Set<string>): void {
  if (!ALLOWED_NODE_TYPES.has(node.type)) {
    throw new ExpressionValidationError(`Disallowed syntax: ${node.type}`);
  }

  switch (node.type) {
    case 'Literal':
      return;

    case 'Identifier': {
      const id = node as jsep.Identifier;
      if (!columnSet.has(id.name.toLowerCase())) {
        throw new ExpressionValidationError(`Unknown column: ${id.name}`);
      }
      return;
    }

    case 'UnaryExpression': {
      const u = node as jsep.UnaryExpression;
      if (!UNARY_OPERATOR_WHITELIST.has(u.operator)) {
        throw new ExpressionValidationError(`Disallowed unary operator: ${u.operator}`);
      }
      assertSafeNode(u.argument, columnSet);
      return;
    }

    case 'BinaryExpression': {
      // jsep-core has no separate LogicalExpression node — && and || arrive here too.
      const b = node as jsep.BinaryExpression;
      if (!BINARY_OPERATOR_WHITELIST.has(b.operator) && !LOGICAL_OPERATOR_WHITELIST.has(b.operator)) {
        throw new ExpressionValidationError(`Disallowed operator: ${b.operator}`);
      }
      assertSafeNode(b.left, columnSet);
      assertSafeNode(b.right, columnSet);
      return;
    }

    case 'ConditionalExpression': {
      const c = node as jsep.ConditionalExpression;
      assertSafeNode(c.test, columnSet);
      assertSafeNode(c.consequent, columnSet);
      assertSafeNode(c.alternate, columnSet);
      return;
    }

    case 'CallExpression': {
      const call = node as jsep.CallExpression;
      if (call.callee.type !== 'Identifier') {
        // Blocks any computed/member callee outright — there is no syntax this evaluator
        // accepts that can ever make the callee anything but a bare function name.
        throw new ExpressionValidationError('Function calls must use a plain function name');
      }
      const name = (call.callee as jsep.Identifier).name.toUpperCase();
      const spec = FUNCTION_TABLE[name];
      if (!spec) {
        throw new ExpressionValidationError(`Unknown function: ${name}`);
      }
      const [min, max] = spec.arity;
      if (call.arguments.length < min || (max !== null && call.arguments.length > max)) {
        throw new ExpressionValidationError(
          `${name} expects ${arityLabel(min, max)} argument(s), got ${call.arguments.length}`
        );
      }
      call.arguments.forEach((arg) => assertSafeNode(arg, columnSet));
      return;
    }

    default:
      // Unreachable: every member of ALLOWED_NODE_TYPES is handled above. Kept as
      // defense-in-depth against that set and this switch ever drifting apart.
      throw new ExpressionValidationError(`Disallowed syntax: ${node.type}`);
  }
}

function arityLabel(min: number, max: number | null): string {
  if (max === null) return `at least ${min}`;
  if (min === max) return `exactly ${min}`;
  return `${min}-${max}`;
}

// ---- Evaluation -------------------------------------------------------------------------

function evaluateNode(node: jsep.Expression, row: Record<string, CellValue>): CellValue {
  switch (node.type) {
    case 'Literal':
      return (node as jsep.Literal).value as CellValue;

    case 'Identifier': {
      // Case-insensitive: assertSafeNode validates column references case-insensitively
      // (matching the derive editor's autocomplete), so resolution must match that here —
      // an exact-case row-key lookup alone would silently return null for "Price" against
      // a row keyed "price".
      const name = (node as jsep.Identifier).name;
      if (Object.prototype.hasOwnProperty.call(row, name)) return row[name] ?? null;
      const lowerName = name.toLowerCase();
      const matchKey = Object.keys(row).find((k) => k.toLowerCase() === lowerName);
      return matchKey === undefined ? null : (row[matchKey] ?? null);
    }

    case 'UnaryExpression': {
      const u = node as jsep.UnaryExpression;
      const val = evaluateNode(u.argument, row);
      if (u.operator === '!') return !isTruthy(val);
      // operator === '-'
      if (val === null) return null;
      const n = Number(val);
      return Number.isNaN(n) ? null : -n;
    }

    case 'BinaryExpression': {
      const b = node as jsep.BinaryExpression;
      if (b.operator === '&&') {
        const left = evaluateNode(b.left, row);
        return isTruthy(left) ? evaluateNode(b.right, row) : left;
      }
      if (b.operator === '||') {
        const left = evaluateNode(b.left, row);
        return isTruthy(left) ? left : evaluateNode(b.right, row);
      }
      return evaluateBinary(b.operator, evaluateNode(b.left, row), evaluateNode(b.right, row));
    }

    case 'ConditionalExpression': {
      const c = node as jsep.ConditionalExpression;
      return isTruthy(evaluateNode(c.test, row)) ? evaluateNode(c.consequent, row) : evaluateNode(c.alternate, row);
    }

    case 'CallExpression': {
      const call = node as jsep.CallExpression;
      const name = (call.callee as jsep.Identifier).name.toUpperCase();
      const spec = FUNCTION_TABLE[name]; // presence + arity already guaranteed by parse-time validation
      const args = call.arguments.map((arg) => evaluateNode(arg, row));
      return spec.impl(args);
    }

    default:
      // Unreachable post-validation; only reachable if a ParsedExpression's ast is
      // constructed by hand rather than via parse().
      throw new ExpressionValidationError(`Disallowed syntax: ${node.type}`);
  }
}

function evaluateBinary(operator: string, left: CellValue, right: CellValue): CellValue {
  if (operator === '==') return left === right;
  if (operator === '!=') return left !== right;
  if (left === null || right === null) return null;

  switch (operator) {
    case '+': {
      // Numeric text adds as numbers ("3" + "4" = 7), anything else joins as text.
      const ln = asPlainNumber(left);
      const rn = asPlainNumber(right);
      if (ln !== null && rn !== null) return ln + rn;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const result = (left as any) + (right as any);
      return typeof result === 'number' && Number.isNaN(result) ? null : result;
    }
    case '-':
      return nanToNull(Number(left) - Number(right));
    case '*':
      return nanToNull(Number(left) * Number(right));
    case '/': {
      const r = Number(right);
      return r === 0 ? null : nanToNull(Number(left) / r);
    }
    // Note: jsep tokenizes '^' as XOR's operator string by convention, but this evaluator
    // never defers to native JS operator semantics — '^' means exponentiation here (Excel's
    // convention, matching this whitelist's non-programmer audience), not bitwise XOR.
    case '^':
      return nanToNull(Math.pow(Number(left), Number(right)));
    case '%': {
      const r = Number(right);
      return r === 0 ? null : nanToNull(Number(left) % r);
    }
    case '<':
      return compareValues(left, right) < 0;
    case '<=':
      return compareValues(left, right) <= 0;
    case '>':
      return compareValues(left, right) > 0;
    case '>=':
      return compareValues(left, right) >= 0;
    default:
      // Unreachable: operator was already checked against the whitelist at parse time.
      throw new ExpressionValidationError(`Disallowed operator: ${operator}`);
  }
}

/** Numbers (or plain numeric text) compare as numbers; otherwise JS's own ordering, as
 *  before. NaN result (e.g. null vs number) makes every comparison false. */
function compareValues(left: unknown, right: unknown): number {
  const ln = asPlainNumber(left);
  const rn = asPlainNumber(right);
  if (ln !== null && rn !== null) return ln - rn;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const l = left as any, r = right as any;
  return l < r ? -1 : l > r ? 1 : l === r ? 0 : NaN;
}

function nanToNull(n: number): number | null {
  return Number.isNaN(n) ? null : n;
}
