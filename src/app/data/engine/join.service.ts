import { Injectable } from '@angular/core';
import { Cell, CellValue, ColumnInfo } from '../models/column.model';
import { Table } from '../models/table.model';
import { Cardinality, JoinType } from '../models/step.model';
import { JoinDiagnostics } from '../models/pipeline.model';

interface KeyIndex {
  /** composite key -> row indexes sharing that key (only rows with no null key component) */
  keyed: Map<string, number[]>;
  /** indexes of rows where at least one key component was null/missing — never matchable */
  nullKeyRowIndexes: number[];
}

/**
 * Hash join + cardinality validation over in-memory Tables. All computation is exact (no
 * sampling/estimation) — everything runs in the browser's own memory, with no artificial
 * row limit.
 */
@Injectable({ providedIn: 'root' })
export class JoinService {
  analyze(
    left: Table,
    right: Table,
    leftKeys: string[],
    rightKeys: string[],
    cardinality: Cardinality,
    joinType: JoinType
  ): JoinDiagnostics {
    const leftIndex = buildKeyIndex(left, resolveColumnIndexes(left, leftKeys));
    const rightIndex = buildKeyIndex(right, resolveColumnIndexes(right, rightKeys));

    let matchedPairs = 0;
    let unmatchedLeftRows = leftIndex.nullKeyRowIndexes.length;
    let unmatchedRightRows = rightIndex.nullKeyRowIndexes.length;

    for (const [key, leftIdxs] of leftIndex.keyed) {
      const rightIdxs = rightIndex.keyed.get(key);
      if (rightIdxs) {
        matchedPairs += leftIdxs.length * rightIdxs.length;
      } else {
        unmatchedLeftRows += leftIdxs.length;
      }
    }
    for (const [key, rightIdxs] of rightIndex.keyed) {
      if (!leftIndex.keyed.has(key)) unmatchedRightRows += rightIdxs.length;
    }

    const cardinalityCheck = checkCardinality(leftIndex.keyed, rightIndex.keyed, cardinality);

    return {
      cardinalityHolds: cardinalityCheck.holds,
      cardinalityWarning: cardinalityCheck.warning,
      expectedOutputRowCount: expectedOutputRowCount(joinType, matchedPairs, unmatchedLeftRows, unmatchedRightRows),
      unmatchedLeftRowCount: unmatchedLeftRows,
      unmatchedRightRowCount: unmatchedRightRows,
      matchedPairs
    };
  }

  execute(left: Table, right: Table, leftKeys: string[], rightKeys: string[], joinType: JoinType): Table {
    const leftColIdx = resolveColumnIndexes(left, leftKeys);
    const rightColIdx = resolveColumnIndexes(right, rightKeys);
    const rightIndex = buildKeyIndex(right, rightColIdx);

    const outputColumns = buildOutputColumns(left.columns, right.columns);
    const emptyRightRow: Cell[] = right.columns.map(() => ({ raw: '', value: null }));
    const emptyLeftRow: Cell[] = left.columns.map(() => ({ raw: '', value: null }));

    const rows: Cell[][] = [];
    const consumedRight = new Set<number>();

    left.rows.forEach((leftRow) => {
      const key = compositeKey(leftRow, leftColIdx);
      const rightIdxs = key === null ? undefined : rightIndex.keyed.get(key);
      if (rightIdxs && rightIdxs.length) {
        for (const ri of rightIdxs) {
          consumedRight.add(ri);
          rows.push([...leftRow, ...right.rows[ri]]);
        }
      } else if (joinType === 'left' || joinType === 'full') {
        rows.push([...leftRow, ...emptyRightRow]);
      }
    });

    if (joinType === 'right' || joinType === 'full') {
      right.rows.forEach((rightRow, ri) => {
        if (!consumedRight.has(ri)) {
          rows.push([...emptyLeftRow, ...rightRow]);
        }
      });
    }

    return { columns: outputColumns, rows };
  }
}

function resolveColumnIndexes(table: Table, keyColumnNames: string[]): number[] {
  return keyColumnNames.map((name) => {
    const idx = table.columns.findIndex((c) => c.name === name);
    if (idx === -1) throw new Error(`Join key column not found: ${name}`);
    return idx;
  });
}

function buildKeyIndex(table: Table, colIndexes: number[]): KeyIndex {
  const keyed = new Map<string, number[]>();
  const nullKeyRowIndexes: number[] = [];

  table.rows.forEach((row, i) => {
    const key = compositeKey(row, colIndexes);
    if (key === null) {
      nullKeyRowIndexes.push(i);
      return;
    }
    const bucket = keyed.get(key);
    if (bucket) bucket.push(i);
    else keyed.set(key, [i]);
  });

  return { keyed, nullKeyRowIndexes };
}

/**
 * Joins coerced typed values with a type tag per field (so numeric 12 and string "12" never
 * collide), separated by . Returns null if any key component is null/missing — a
 * missing key never matches anything, matching standard SQL NULL join semantics.
 */
function compositeKey(row: Cell[], colIndexes: number[]): string | null {
  const parts: string[] = [];
  for (const idx of colIndexes) {
    const v: CellValue = row[idx]?.value ?? null;
    if (v === null) return null;
    const tag = typeof v === 'number' ? 'n' : typeof v === 'boolean' ? 'b' : 's';
    parts.push(`${tag}:${v}`);
  }
  return parts.join('');
}

function humanizeKey(key: string): string {
  return key
    .split('')
    .map((part) => part.slice(part.indexOf(':') + 1))
    .join(', ');
}

function checkCardinality(
  leftKeyed: Map<string, number[]>,
  rightKeyed: Map<string, number[]>,
  cardinality: Cardinality
): { holds: boolean; warning: string | null } {
  const leftDupKeys = [...leftKeyed.entries()].filter(([, idxs]) => idxs.length > 1);
  const rightDupKeys = [...rightKeyed.entries()].filter(([, idxs]) => idxs.length > 1);

  const violation = ((): { side: 'left' | 'right'; dupKeys: [string, number[]][] } | null => {
    if (cardinality === 'one-to-one') {
      if (leftDupKeys.length) return { side: 'left', dupKeys: leftDupKeys };
      if (rightDupKeys.length) return { side: 'right', dupKeys: rightDupKeys };
      return null;
    }
    if (cardinality === 'one-to-many') {
      return leftDupKeys.length ? { side: 'left', dupKeys: leftDupKeys } : null;
    }
    // many-to-one
    return rightDupKeys.length ? { side: 'right', dupKeys: rightDupKeys } : null;
  })();

  if (!violation) return { holds: true, warning: null };

  const extraRows = computeExtraRows(leftKeyed, rightKeyed, cardinality);
  const exampleKey = humanizeKey(violation.dupKeys[0][0]);
  const dupCount = violation.dupKeys.length;
  const warning =
    `You asserted ${cardinality} but the ${violation.side} key has ${dupCount} duplicate value${dupCount === 1 ? '' : 's'} ` +
    `(e.g. "${exampleKey}") — this join will produce ${extraRows} extra row${extraRows === 1 ? '' : 's'}.`;

  return { holds: false, warning };
}

/** Exact count of output rows beyond what the asserted cardinality implies, from real data. */
function computeExtraRows(
  leftKeyed: Map<string, number[]>,
  rightKeyed: Map<string, number[]>,
  cardinality: Cardinality
): number {
  let extra = 0;
  for (const [key, leftIdxs] of leftKeyed) {
    const rightIdxs = rightKeyed.get(key);
    if (!rightIdxs) continue;
    const pairs = leftIdxs.length * rightIdxs.length;
    const expected =
      cardinality === 'one-to-one' ? 1 : cardinality === 'one-to-many' ? rightIdxs.length : leftIdxs.length;
    extra += Math.max(0, pairs - expected);
  }
  return extra;
}

function expectedOutputRowCount(
  joinType: JoinType,
  matchedPairs: number,
  unmatchedLeftRows: number,
  unmatchedRightRows: number
): number {
  switch (joinType) {
    case 'inner':
      return matchedPairs;
    case 'left':
      return matchedPairs + unmatchedLeftRows;
    case 'right':
      return matchedPairs + unmatchedRightRows;
    case 'full':
      return matchedPairs + unmatchedLeftRows + unmatchedRightRows;
  }
}

function buildOutputColumns(leftCols: ColumnInfo[], rightCols: ColumnInfo[]): ColumnInfo[] {
  const leftNames = new Set(leftCols.map((c) => c.name));
  const renamedRight = rightCols.map((c) => (leftNames.has(c.name) ? { ...c, name: `${c.name}_2` } : c));
  return [...leftCols, ...renamedRight];
}
