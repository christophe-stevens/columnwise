import { Injectable } from '@angular/core';
import { Cell } from '../models/column.model';
import { Table } from '../models/table.model';
import { DedupeStep } from '../models/step.model';

export interface DedupeResult {
  output: Table;
  /** The rows that lost to a kept duplicate, in original order — never silently dropped. */
  removed: Table;
  duplicateGroupCount: number;
  blankKeyRowCount: number;
}

/**
 * Two rows are duplicates when their text matches in every compared column — exactly, or
 * ignoring letter case and leading/trailing spaces when ignoreCaseAndSpaces is set. For each
 * group of duplicates one row survives — the first one, or the one with the most / fewest
 * non-empty cells among the columns *not* compared (ties go to the earliest row). Kept rows stay
 * in their original order, so the output reads like the input with the extra copies taken out.
 *
 * In only-these-columns mode the ticked columns act as a record key, and a blank key value
 * means "unknown", not "the same": two rows with no email are not the same person. Such rows
 * are always kept and never matched. The other modes compare many columns, where blanks are
 * ordinary values (an exact duplicate row with an empty cell is still a duplicate).
 */
@Injectable({ providedIn: 'root' })
export class DedupeService {
  execute(table: Table, step: DedupeStep): DedupeResult {
    const compareIdxs = comparedColumnIndexes(table, step);
    const compareSet = new Set(compareIdxs);
    const otherIdxs = table.columns.map((_, i) => i).filter((i) => !compareSet.has(i));
    const normalize = step.ignoreCaseAndSpaces ? (raw: string) => raw.trim().toLowerCase() : (raw: string) => raw;

    // Row identity -> index of the row currently winning that group.
    const winners = new Map<string, number>();
    const groupSizes = new Map<string, number>();
    const blankKeyIdxs: number[] = [];

    table.rows.forEach((row, rowIdx) => {
      if (step.compareMode === 'onlyThese' && compareIdxs.some((i) => isBlank(row[i]))) {
        blankKeyIdxs.push(rowIdx);
        return;
      }

      const key = JSON.stringify(compareIdxs.map((i) => normalize(row[i].raw)));
      groupSizes.set(key, (groupSizes.get(key) ?? 0) + 1);

      const current = winners.get(key);
      if (current === undefined) {
        winners.set(key, rowIdx);
        return;
      }
      if (step.keep === 'first') return;
      const challenger = filledCount(row, otherIdxs);
      const incumbent = filledCount(table.rows[current], otherIdxs);
      const better = step.keep === 'mostComplete' ? challenger > incumbent : challenger < incumbent;
      if (better) winners.set(key, rowIdx);
    });

    const keptIdxs = new Set([...winners.values(), ...blankKeyIdxs]);
    const kept: Cell[][] = [];
    const removed: Cell[][] = [];
    table.rows.forEach((row, i) => (keptIdxs.has(i) ? kept : removed).push(row));

    const duplicateGroupCount = [...groupSizes.values()].filter((n) => n > 1).length;

    return {
      output: { columns: table.columns, rows: kept },
      removed: { columns: table.columns, rows: removed },
      duplicateGroupCount,
      blankKeyRowCount: blankKeyIdxs.length
    };
  }
}

/** Indexes of the columns that define row identity. Names that don't exist in the input (e.g.
 *  renamed by an upstream step) are ignored rather than treated as an error. */
export function comparedColumnIndexes(table: Table, step: DedupeStep): number[] {
  const listed = new Set(step.columns);
  const all = table.columns.map((_, i) => i);
  if (step.compareMode === 'allColumns') return all;
  if (step.compareMode === 'onlyThese') return all.filter((i) => listed.has(table.columns[i].name));
  return all.filter((i) => !listed.has(table.columns[i].name));
}

function isBlank(cell: Cell): boolean {
  return cell.raw.trim() === '';
}

function filledCount(row: Cell[], idxs: number[]): number {
  return idxs.reduce((n, i) => (isBlank(row[i]) ? n : n + 1), 0);
}
