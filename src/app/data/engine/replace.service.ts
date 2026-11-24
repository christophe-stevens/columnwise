import { Injectable } from '@angular/core';
import { Cell } from '../models/column.model';
import { Table } from '../models/table.model';
import { ReplaceStep } from '../models/step.model';
import { TypeInferenceService, columnFormat } from '../parsing/type-inference.service';

export interface ReplaceResult {
  output: Table;
  cellsChanged: number;
}

/**
 * Whole-cell mode is a first-match-wins lookup against the pair list, evaluated against the
 * original cell text — well-defined even if two pairs happen to share a `from`. Substring mode
 * is a sequential chained replace-all: each pair operates on the *previous* pair's
 * already-replaced result, in list order (so e.g. "cat"->"dog" then "dog"->"fish" on a cell
 * containing "cat" ends up "fish" — deliberate, documented in the editor's hint text).
 */
@Injectable({ providedIn: 'root' })
export class ReplaceService {
  constructor(private readonly typeInference: TypeInferenceService) {}

  execute(table: Table, step: ReplaceStep): ReplaceResult {
    const targetIdxs =
      step.scope === 'allColumns'
        ? table.columns.map((_, i) => i)
        : [table.columns.findIndex((c) => c.name === step.column)].filter((i) => i !== -1);
    const targetSet = new Set(targetIdxs);

    let cellsChanged = 0;
    const newRows: Cell[][] = table.rows.map((row) =>
      row.map((cell, i) => {
        if (!targetSet.has(i)) return cell;
        const newRaw = applyPairs(cell.raw, step);
        if (newRaw !== cell.raw) cellsChanged++;
        return { raw: newRaw, value: cell.value };
      })
    );

    const newColumns = table.columns.map((col, i) => {
      if (!targetSet.has(i)) return col;
      const rawValues = newRows.map((row) => [row[i].raw]);
      const [info] = this.typeInference.inferColumnTypes([col.name], rawValues);
      return info;
    });

    for (const i of targetIdxs) {
      const col = newColumns[i];
      const format = columnFormat(col);
      for (const row of newRows) {
        row[i] = { raw: row[i].raw, value: this.typeInference.coerceValue(row[i].raw, col.type, format) };
      }
    }

    return { output: { columns: newColumns, rows: newRows }, cellsChanged };
  }
}

function applyPairs(raw: string, step: ReplaceStep): string {
  if (step.matchMode === 'wholeCell') {
    const pair = step.pairs.find((p) => equalsFold(p.from, raw, step.caseSensitive));
    return pair ? pair.to : raw;
  }
  return step.pairs.reduce(
    (text, p) => (p.from === '' ? text : replaceAllLiteral(text, p.from, p.to, step.caseSensitive)),
    raw
  );
}

function equalsFold(a: string, b: string, caseSensitive: boolean): boolean {
  return caseSensitive ? a === b : a.toLowerCase() === b.toLowerCase();
}

/** Literal (non-regex) substring replace-all — same "no dynamic eval/regex surface" posture
 *  the expression evaluator already holds itself to. */
function replaceAllLiteral(text: string, from: string, to: string, caseSensitive: boolean): string {
  const haystack = caseSensitive ? text : text.toLowerCase();
  const needle = caseSensitive ? from : from.toLowerCase();

  let result = '';
  let searchFrom = 0;
  let idx = haystack.indexOf(needle, searchFrom);
  while (idx !== -1) {
    result += text.slice(searchFrom, idx) + to;
    searchFrom = idx + from.length;
    idx = haystack.indexOf(needle, searchFrom);
  }
  result += text.slice(searchFrom);
  return result;
}
