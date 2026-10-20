import { Injectable } from '@angular/core';
import { Cell, CellValue, ColumnInfo } from '../models/column.model';
import { Table } from '../models/table.model';
import { DeriveStep } from '../models/step.model';
import { ExpressionEvaluatorService } from '../expression/expression-evaluator.service';
import { TypeInferenceService } from '../parsing/type-inference.service';

export interface DeriveResult {
  output: Table;
  /** Rows whose expression failed to evaluate, when quarantineOnError is set. */
  quarantine: Table;
}

@Injectable({ providedIn: 'root' })
export class DeriveService {
  constructor(
    private readonly evaluator: ExpressionEvaluatorService,
    private readonly typeInference: TypeInferenceService
  ) {}

  execute(table: Table, step: DeriveStep): DeriveResult {
    const columnNames = table.columns.map((c) => c.name);
    const parsed = this.evaluator.parse(step.expression, columnNames);

    const targetIdx =
      step.mode === 'transformInPlace' ? table.columns.findIndex((c) => c.name === step.targetColumnName) : -1;
    if (step.mode === 'transformInPlace' && targetIdx === -1) {
      throw new Error(`Column not found for transform: ${step.targetColumnName}`);
    }

    const keptRows: Cell[][] = [];
    const quarantinedRows: Cell[][] = [];
    const derivedValues: CellValue[] = []; // aligned with keptRows, used for output-column type inference

    for (const row of table.rows) {
      const rowRecord = rowToRecord(table.columns, row);
      let derivedValue: CellValue = null;
      let failed = false;
      try {
        derivedValue = this.evaluator.evaluateRow(parsed, rowRecord);
      } catch {
        failed = true;
      }

      if (failed) {
        if (step.quarantineOnError) {
          quarantinedRows.push(row);
          continue;
        }
        derivedValue = null;
      }

      const newCell: Cell = { raw: derivedValue === null ? '' : String(derivedValue), value: derivedValue };
      const fullRow = step.mode === 'transformInPlace' ? row.map((c, i) => (i === targetIdx ? newCell : c)) : [...row, newCell];
      keptRows.push(fullRow);
      derivedValues.push(derivedValue);
    }

    const derivedColumnInfo = this.inferDerivedColumnInfo(step.targetColumnName, derivedValues);
    const fullColumns: ColumnInfo[] =
      step.mode === 'transformInPlace'
        ? table.columns.map((c, i) => (i === targetIdx ? derivedColumnInfo : c))
        : [...table.columns, derivedColumnInfo];

    const dropSet = new Set(step.mode === 'newColumn' ? step.dropSourceColumns : []);
    const keepIndexes = fullColumns.map((_, i) => i).filter((i) => !dropSet.has(fullColumns[i].name));

    return {
      output: {
        columns: keepIndexes.map((i) => fullColumns[i]),
        rows: keptRows.map((row) => keepIndexes.map((i) => row[i]))
      },
      quarantine: { columns: table.columns, rows: quarantinedRows }
    };
  }

  private inferDerivedColumnInfo(name: string, values: CellValue[]): ColumnInfo {
    const asRows = values.map((v) => [v === null ? '' : String(v)]);
    const [info] = this.typeInference.inferColumnTypes([name], asRows);
    return info;
  }
}

function rowToRecord(columns: ColumnInfo[], row: Cell[]): Record<string, CellValue> {
  const record: Record<string, CellValue> = {};
  columns.forEach((col, i) => {
    record[col.name] = row[i]?.value ?? null;
  });
  return record;
}
