import { Injectable } from '@angular/core';
import { CellValue, ColumnInfo, ColumnType } from '../models/column.model';

const SAMPLE_ROWS_FOR_TYPE_INFERENCE = 300;
/** A non-string type only "counts" at this confidence or above — below it, the column is
 *  reported as plain text instead of a shaky numeric/date/boolean guess. This is also the
 *  bar a column must clear before its rare non-matching values get row-quarantined (see
 *  rowMatchesColumns below) rather than just silently coerced to null in place. */
const CONFIDENT_TYPE_THRESHOLD = 90;

const BOOLEAN_VALUES: Record<string, true> = { true: true, false: true, yes: true, no: true, y: true, n: true };
const NUMERIC_RE = /^-?\d+(\.\d+)?$/;
// Bare-year alternative (19|20)\d{2} lets a plain "2016" be read as a year rather than
// falling through to the numeric check. Deliberately narrow (1900-2099) to avoid mistaking
// arbitrary 4-digit codes for years. Ported from landing/app.js after the same fix there.
const DATE_RE =
  /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?)?$|^\d{1,2}\/\d{1,2}\/\d{2,4}$|^\d{1,2}-\d{1,2}-\d{2,4}$|^(19|20)\d{2}$/;

/**
 * Ported from landing/app.js inferColumnTypes/valueMatchesType — same heuristics, same
 * check order (boolean, then date, then numeric, then string) so a bare year like "2016"
 * is read as a date rather than shadowed by the numeric check.
 */
@Injectable({ providedIn: 'root' })
export class TypeInferenceService {
  inferColumnTypes(header: string[], dataRows: string[][]): ColumnInfo[] {
    const sample = dataRows.slice(0, SAMPLE_ROWS_FOR_TYPE_INFERENCE);

    return header.map((name, colIndex) => {
      const counts: Record<ColumnType, number> = { numeric: 0, date: 0, boolean: 0, string: 0 };
      let nonEmpty = 0;

      for (const row of sample) {
        const raw = row[colIndex];
        if (raw === undefined) continue;
        const value = raw.trim();
        if (value === '') continue;
        nonEmpty++;

        if (Object.prototype.hasOwnProperty.call(BOOLEAN_VALUES, value.toLowerCase())) {
          counts.boolean++;
        } else if (DATE_RE.test(value) && !isNaN(Date.parse(value))) {
          counts.date++;
        } else if (NUMERIC_RE.test(value)) {
          counts.numeric++;
        } else {
          counts.string++;
        }
      }

      if (nonEmpty === 0) {
        return { name, type: 'string', confidence: null, empty: true } satisfies ColumnInfo;
      }

      let winner: ColumnType = 'string';
      let winnerCount = counts.string;
      (['numeric', 'date', 'boolean'] as ColumnType[]).forEach((type) => {
        if (counts[type] > winnerCount) {
          winner = type;
          winnerCount = counts[type];
        }
      });

      const confidence = Math.round((winnerCount / nonEmpty) * 100);
      // A non-string type that doesn't clear the confidence bar isn't a real enough signal to
      // call the column numeric/date/boolean — report it as text instead of a shaky guess.
      if (winner !== 'string' && confidence < CONFIDENT_TYPE_THRESHOLD) {
        return { name, type: 'string', confidence: null, empty: false } satisfies ColumnInfo;
      }
      return { name, type: winner, confidence, empty: false } satisfies ColumnInfo;
    });
  }

  /** True iff every non-empty cell in `row` matches its column's declared type, for columns
   *  confident enough to matter (see CONFIDENT_TYPE_THRESHOLD — a column inference already
   *  downgrades to 'string' below that bar, so checking `type !== 'string'` here is exactly
   *  "is this column confident"). Used to split newly-loaded rows into clean vs quarantined:
   *  a row quarantines on any confident column it fails, not just the non-matching cell. */
  rowMatchesColumns(row: string[], columns: ColumnInfo[]): boolean {
    return columns.every((col, i) => {
      if (col.type === 'string') return true;
      const raw = row[i];
      if (raw === undefined || raw.trim() === '') return true;
      return this.valueMatchesType(raw.trim(), col.type);
    });
  }

  /** Same predicates used for inference, applied to a single value against a chosen type. */
  valueMatchesType(value: string, type: ColumnType): boolean {
    if (type === 'boolean') return Object.prototype.hasOwnProperty.call(BOOLEAN_VALUES, value.toLowerCase());
    if (type === 'date') return DATE_RE.test(value) && !isNaN(Date.parse(value));
    if (type === 'numeric') return NUMERIC_RE.test(value);
    return true; // string accepts any value
  }

  /** Coerces raw text to a typed cell value; returns null if it doesn't conform (empty or mismatched). */
  coerceValue(raw: string, type: ColumnType): CellValue {
    const value = raw.trim();
    if (value === '') return null;
    switch (type) {
      case 'numeric':
        return NUMERIC_RE.test(value) ? Number(value) : null;
      case 'boolean': {
        const lower = value.toLowerCase();
        if (!Object.prototype.hasOwnProperty.call(BOOLEAN_VALUES, lower)) return null;
        return lower === 'true' || lower === 'yes' || lower === 'y';
      }
      case 'date':
        return DATE_RE.test(value) && !isNaN(Date.parse(value)) ? value : null;
      default:
        return raw;
    }
  }

  formatTypeLabel(info: Pick<ColumnInfo, 'type' | 'confidence' | 'empty'>): string {
    const label = capitalize(info.type);
    if (info.empty) return `${label} (empty column)`;
    if (info.confidence === null || info.confidence >= 90) return label;
    return `${label} (~${info.confidence}% match)`;
  }
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
