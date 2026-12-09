export type StepInputRef =
  | { kind: 'source'; sourceId: string }
  | { kind: 'step'; stepId: string };

export function refKey(ref: StepInputRef): string {
  return ref.kind === 'source' ? `source:${ref.sourceId}` : `step:${ref.stepId}`;
}

interface StepBase {
  id: string;
  name?: string;
}

export interface DeriveStep extends StepBase {
  type: 'derive';
  input: StepInputRef;
  mode: 'newColumn' | 'transformInPlace';
  /** Name of the new column (newColumn mode) or the column being transformed (transformInPlace mode). */
  targetColumnName: string;
  expression: string;
  /** Source column(s) to drop after deriving. Only meaningful in newColumn mode. */
  dropSourceColumns: string[];
  /** When true, rows where the expression fails to evaluate are quarantined instead of dropped. */
  quarantineOnError: boolean;
}

export type Cardinality = 'one-to-one' | 'one-to-many' | 'many-to-one';
export type JoinType = 'inner' | 'left' | 'right' | 'full';

export interface JoinStep extends StepBase {
  type: 'join';
  left: StepInputRef;
  right: StepInputRef;
  leftKeys: string[];
  rightKeys: string[];
  cardinality: Cardinality;
  joinType: JoinType;
  /** Resets to false whenever this step's own params change (see PipelineStore.updateStep). */
  confirmed: boolean;
}

export type AggKind = 'sum' | 'count' | 'countDistinct' | 'mean' | 'median' | 'ci95';
export type CiDisplay = 'twoColumns' | 'oneFormatted';

export interface AggregateMetric {
  column: string;
  aggregations: AggKind[];
  /** Required only when 'ci95' is among aggregations. */
  ciDisplay?: CiDisplay;
}

export interface AggregateStep extends StepBase {
  type: 'aggregate';
  input: StepInputRef;
  groupBy: string[];
  metrics: AggregateMetric[];
}

export interface SelectColumnsStep extends StepBase {
  type: 'selectColumns';
  input: StepInputRef;
  mode: 'keep' | 'drop';
  columns: string[];
}

export type FilterMode = 'column' | 'expression';
export type FilterOperator =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'lt'
  | 'gte'
  | 'lte'
  | 'contains'
  | 'notContains'
  | 'startsWith'
  | 'endsWith'
  | 'isEmpty'
  | 'isNotEmpty';

export interface FilterStep extends StepBase {
  type: 'filter';
  input: StepInputRef;
  mode: FilterMode;
  /** Meaningful only when mode === 'column'. */
  column: string;
  operator: FilterOperator;
  /** Raw text as typed; unused for isEmpty/isNotEmpty. */
  compareValue: string;
  /** Applies only to the 4 text operators (contains/notContains/startsWith/endsWith). */
  caseSensitive: boolean;
  /** Meaningful only when mode === 'expression'. A row is kept iff this evaluates truthy. */
  expression: string;
}

export type ReplaceScope = 'allColumns' | 'oneColumn';
export type ReplaceMatchMode = 'wholeCell' | 'substring';

export interface ReplacePair {
  from: string;
  to: string;
}

export interface ReplaceStep extends StepBase {
  type: 'replace';
  input: StepInputRef;
  scope: ReplaceScope;
  /** Meaningful only when scope === 'oneColumn'. */
  column: string;
  matchMode: ReplaceMatchMode;
  caseSensitive: boolean;
  /** A single find/replace is just pairs.length === 1 — this one shape covers both that case
   *  and a multi-row equivalence/recode table. */
  pairs: ReplacePair[];
}

/** Which columns decide whether two rows are "the same row". */
export type DedupeCompareMode = 'allColumns' | 'allExcept' | 'onlyThese';
/** Which row of a duplicate group survives. Completeness is counted over the columns that are
 *  *not* compared — the compared ones are identical across the group by definition. */
export type DedupeKeep = 'first' | 'mostComplete' | 'leastComplete';

export interface DedupeStep extends StepBase {
  type: 'dedupe';
  input: StepInputRef;
  compareMode: DedupeCompareMode;
  /** Columns left out of (allExcept) or making up (onlyThese) the comparison; unused for allColumns. */
  columns: string[];
  keep: DedupeKeep;
  /** When true, compared values match regardless of letter case and leading/trailing spaces. */
  ignoreCaseAndSpaces: boolean;
}

/** Renames columns; rows are untouched. `renames` reuses ReplacePair (from = current name,
 *  to = new name); pairs with an empty `to`, or naming a column that isn't there, are skipped. */
export interface RenameStep extends StepBase {
  type: 'rename';
  input: StepInputRef;
  renames: ReplacePair[];
}

/** One column's chosen type in a Set column types step. The numeric format fields come from
 *  "Guess types" (e.g. a column written "1.234,5 €") and are optional. */
export interface ColumnTypeSpec {
  name: string;
  type: import('./column.model').ColumnType;
  decimalSeparator?: string;
  thousandsSeparator?: string;
  unit?: string;
}

/** Casts columns to number / date / yes-no / text. Rows with a value that doesn't fit are set
 *  aside (kept, downloadable), never silently dropped. Columns not listed are left as they are. */
export interface SetTypesStep extends StepBase {
  type: 'setTypes';
  input: StepInputRef;
  columns: ColumnTypeSpec[];
}

export type Step = DeriveStep | JoinStep | AggregateStep | SelectColumnsStep | FilterStep | ReplaceStep | DedupeStep | RenameStep | SetTypesStep;

export function stepInputs(step: Step): StepInputRef[] {
  switch (step.type) {
    case 'derive':
    case 'aggregate':
    case 'selectColumns':
    case 'filter':
    case 'replace':
    case 'dedupe':
    case 'rename':
    case 'setTypes':
      return [step.input];
    case 'join':
      return [step.left, step.right];
  }
}
