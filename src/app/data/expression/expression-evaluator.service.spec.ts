import { describe, expect, it } from 'vitest';
import { ExpressionEvaluatorService, ExpressionValidationError } from './expression-evaluator.service';

describe('ExpressionEvaluatorService', () => {
  const svc = new ExpressionEvaluatorService();
  const columns = ['price', 'qty', 'name', 'active', 'note'];

  function evaluate(expr: string, row: Record<string, unknown>) {
    return svc.evaluateRow(svc.parse(expr, columns), row as any);
  }

  describe('operators', () => {
    it('evaluates arithmetic operators', () => {
      expect(evaluate('price + qty', { price: 10, qty: 3 })).toBe(13);
      expect(evaluate('price - qty', { price: 10, qty: 3 })).toBe(7);
      expect(evaluate('price * qty', { price: 10, qty: 3 })).toBe(30);
      expect(evaluate('price / qty', { price: 9, qty: 3 })).toBe(3);
      expect(evaluate('price % qty', { price: 10, qty: 3 })).toBe(1);
    });

    it('returns null instead of dividing by zero', () => {
      expect(evaluate('price / qty', { price: 9, qty: 0 })).toBeNull();
    });

    it('evaluates ^ as exponentiation, not bitwise XOR', () => {
      expect(evaluate('price ^ qty', { price: 2, qty: 3 })).toBe(8);
    });

    it('binds ^ tighter than * and / (e.g. a BMI-style formula)', () => {
      // Must read as price / (qty ^ 2), not (price / qty) ^ 2 — jsep's default precedence
      // table treats '^' as XOR, which binds looser than '/' and would silently give the
      // wrong answer here (2.5 instead of 10) without the precedence override.
      expect(evaluate('price / qty ^ 2', { price: 40, qty: 2 })).toBe(10);
    });

    it('evaluates comparison operators', () => {
      expect(evaluate('price > qty', { price: 10, qty: 3 })).toBe(true);
      expect(evaluate('price <= qty', { price: 10, qty: 3 })).toBe(false);
      expect(evaluate('price == qty', { price: 3, qty: 3 })).toBe(true);
      expect(evaluate('price != qty', { price: 3, qty: 3 })).toBe(false);
    });

    it('short-circuits && and ||', () => {
      expect(evaluate('active && price > 0', { active: true, price: 5 })).toBe(true);
      expect(evaluate('active || price > 0', { active: false, price: 5 })).toBe(true);
      expect(evaluate('active && price > 0', { active: false, price: 5 })).toBe(false);
    });

    it('evaluates unary operators', () => {
      expect(evaluate('-price', { price: 5 })).toBe(-5);
      expect(evaluate('!active', { active: false })).toBe(true);
    });

    it('evaluates the ternary conditional', () => {
      expect(evaluate('price > 10 ? "expensive" : "cheap"', { price: 20 })).toBe('expensive');
      expect(evaluate('price > 10 ? "expensive" : "cheap"', { price: 5 })).toBe('cheap');
    });

    it('propagates null through arithmetic but not through equality', () => {
      expect(evaluate('price + qty', { price: null, qty: 3 })).toBeNull();
      expect(evaluate('price == null', { price: null })).toBe(true);
    });
  });

  describe('whitelisted functions', () => {
    it('evaluates CONCAT, UPPER, LOWER, TRIM, LEN', () => {
      expect(evaluate('CONCAT(name, "!")', { name: 'Ada' })).toBe('Ada!');
      expect(evaluate('UPPER(name)', { name: 'ada' })).toBe('ADA');
      expect(evaluate('LOWER(name)', { name: 'ADA' })).toBe('ada');
      expect(evaluate('TRIM(name)', { name: '  ada  ' })).toBe('ada');
      expect(evaluate('LEN(name)', { name: 'ada' })).toBe(3);
    });

    it('evaluates ROUND with and without a digits argument', () => {
      expect(evaluate('ROUND(price)', { price: 3.7 })).toBe(4);
      expect(evaluate('ROUND(price, 1)', { price: 3.14159 })).toBe(3.1);
    });

    it('evaluates ABS and IF', () => {
      expect(evaluate('ABS(price)', { price: -5 })).toBe(5);
      expect(evaluate('IF(price > 0, "pos", "neg")', { price: 5 })).toBe('pos');
      expect(evaluate('IF(price > 0, "pos", "neg")', { price: -5 })).toBe('neg');
    });

    it('is case-insensitive on function names', () => {
      expect(evaluate('upper(name)', { name: 'ada' })).toBe('ADA');
    });

    it('evaluates SPLIT with a 1-indexed part number', () => {
      expect(evaluate('SPLIT(name, " ", 1)', { name: 'Ada Lovelace' })).toBe('Ada');
      expect(evaluate('SPLIT(name, " ", 2)', { name: 'Ada Lovelace' })).toBe('Lovelace');
    });

    it('returns null when SPLIT is asked for an out-of-range part', () => {
      expect(evaluate('SPLIT(name, " ", 3)', { name: 'Ada Lovelace' })).toBeNull();
    });

    it('evaluates LEFT, RIGHT and MID (1-indexed, spreadsheet-style)', () => {
      expect(evaluate('LEFT(name, 3)', { name: 'Ada Lovelace' })).toBe('Ada');
      expect(evaluate('RIGHT(name, 8)', { name: 'Ada Lovelace' })).toBe('Lovelace');
      expect(evaluate('MID(name, 5, 4)', { name: 'Ada Lovelace' })).toBe('Love');
    });
  });

  describe('column resolution', () => {
    it('resolves identifiers from the row, case-insensitively', () => {
      expect(evaluate('Price', { price: 42 })).toBe(42);
    });

    it('returns null for a missing/undefined cell rather than throwing', () => {
      expect(evaluate('UPPER(name)', {})).toBeNull();
    });
  });

  describe('parse-time safety', () => {
    it('rejects unknown column identifiers', () => {
      expect(() => svc.parse('unknown_col + 1', columns)).toThrow(ExpressionValidationError);
    });

    it('rejects unknown function names, including eval', () => {
      expect(() => svc.parse('eval(name)', columns)).toThrow(ExpressionValidationError);
      expect(() => svc.parse('NOTAREALFUNC(name)', columns)).toThrow(ExpressionValidationError);
    });

    it('rejects calls with the wrong argument count', () => {
      expect(() => svc.parse('UPPER(name, name)', columns)).toThrow(ExpressionValidationError);
      expect(() => svc.parse('IF(active, name)', columns)).toThrow(ExpressionValidationError);
    });

    it('rejects member/property access — no path to "".constructor', () => {
      expect(() => svc.parse('"".constructor', columns)).toThrow(ExpressionValidationError);
      expect(() => svc.parse('name.length', columns)).toThrow(ExpressionValidationError);
    });

    it('rejects a computed/member call callee', () => {
      expect(() => svc.parse('name["toUpperCase"]()', columns)).toThrow(ExpressionValidationError);
    });

    it('rejects `this`', () => {
      expect(() => svc.parse('this', columns)).toThrow(ExpressionValidationError);
    });

    it('rejects `new Function(...)` and other constructor invocation attempts', () => {
      expect(() => svc.parse('new Function("return 1")()', columns)).toThrow(ExpressionValidationError);
    });

    it('rejects array literals', () => {
      expect(() => svc.parse('[1, 2, 3]', columns)).toThrow(ExpressionValidationError);
    });

    it('rejects object literals', () => {
      expect(() => svc.parse('{ a: 1 }', columns)).toThrow(ExpressionValidationError);
    });

    it('rejects assignment', () => {
      expect(() => svc.parse('price = 5', columns)).toThrow(ExpressionValidationError);
    });

    it('rejects disallowed operators outside the whitelist (bitwise, **, ===)', () => {
      expect(() => svc.parse('price ** qty', columns)).toThrow(ExpressionValidationError);
      expect(() => svc.parse('price >>> qty', columns)).toThrow(ExpressionValidationError);
      expect(() => svc.parse('price === qty', columns)).toThrow(ExpressionValidationError);
    });

    it('never reaches the global eval or Function constructor for any rejected input', () => {
      const evilInputs = [
        '"".constructor.constructor("return process")()',
        'this.constructor.constructor("return 1")()',
        'name["const" + "ructor"]',
        'eval("1")'
      ];
      for (const input of evilInputs) {
        expect(() => svc.parse(input, columns)).toThrow(ExpressionValidationError);
      }
    });
  });
});
