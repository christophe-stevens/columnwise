import { Injectable } from '@angular/core';
import { asPlainNumber } from './plain-number';
import { Cell, ColumnInfo, ColumnType } from '../models/column.model';
import { Table } from '../models/table.model';
import { FilterStep } from '../models/step.model';
import { ExpressionEvaluatorService } from '../expression/expression-evaluator.service';
import { isTruthy } from '../expression/expression-tokens';
import { TypeInferenceService, columnFormat } from '../parsing/type-inference.service';
import { rowToRecord } from './row-record';

export interface FilterResult {
  output: Table;
  /** Rows that didn't match — kept inspectable rather than silently dropped. */
  excluded: Table;
}

/**
 * Column mode is hand-rolled structured evaluation, not templated into the expression
 * language — templating a user-entered compareValue into expression text would reopen the
 * quoting/escaping problem the expression evaluator's whitelisted-AST design exists to avoid,
 * for a small closed operator set that doesn't need it.
 */
@Injectable({ providedIn: 'root' })
export class FilterService {
  constructor(
    private readonly evaluator: ExpressionEvaluatorService,
    private readonly typeInference: TypeInferenceService
  ) {}

  execute(table: Table, step: FilterStep): FilterResult {
    if (step.mode === 'expression') {
      const parsed = this.evaluator.parse(step.expression, table.columns.map((c) => c.name));
      return this.split(table, (row) => isTruthy(this.evaluator.evaluateRow(parsed, rowToRecord(table.columns, row))));
    }

    const colIdx = table.columns.findIndex((c) => c.name === step.column);
    const col: ColumnInfo | undefined = table.columns[colIdx];
    return this.split(table, (row) => this.matchesOperator(row[colIdx], col, step));
  }

  private matchesOperator(cell: Cell | undefined, col: ColumnInfo | undefined, step: FilterStep): boolean {
    const colType: ColumnType = col?.type ?? 'string';
    if (!cell) return false;

    if (step.operator === 'isEmpty') return cell.raw.trim() === '';
    if (step.operator === 'isNotEmpty') return cell.raw.trim() !== '';

    if (step.operator === 'contains' || step.operator === 'notContains' || step.operator === 'startsWith' || step.operator === 'endsWith') {
      const raw = step.caseSensitive ? cell.raw : cell.raw.toLowerCase();
      const compare = step.caseSensitive ? step.compareValue : step.compareValue.toLowerCase();
      const hit =
        step.operator === 'contains'
          ? raw.includes(compare)
          : step.operator === 'notContains'
            ? !raw.includes(compare)
            : step.operator === 'startsWith'
              ? raw.startsWith(compare)
              : raw.endsWith(compare);
      return hit;
    }

    // eq/neq/gt/lt/gte/lte
    const compareValue = this.typeInference.coerceValue(step.compareValue, colType, col && columnFormat(col));
    if (step.operator === 'eq') return cell.value === compareValue;
    if (step.operator === 'neq') return cell.value !== compareValue;
    if (cell.value === null || compareValue === null) return false; // gt/lt/gte/lte: null never compares true
    // Plain numeric text compares as numbers ("9" < "10"), so this works with type detection off.
    const ln = asPlainNumber(cell.value);
    const rn = asPlainNumber(compareValue);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const left = (ln !== null && rn !== null ? ln : cell.value) as any;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const right = (ln !== null && rn !== null ? rn : compareValue) as any;
    if (step.operator === 'gt') return left > right;
    if (step.operator === 'lt') return left < right;
    if (step.operator === 'gte') return left >= right;
    return left <= right; // lte
  }

  private split(table: Table, keep: (row: Cell[]) => boolean): FilterResult {
    const kept: Cell[][] = [];
    const excludedRows: Cell[][] = [];
    for (const row of table.rows) (keep(row) ? kept : excludedRows).push(row);
    return {
      output: { columns: table.columns, rows: kept },
      excluded: { columns: table.columns, rows: excludedRows }
    };
  }
}
