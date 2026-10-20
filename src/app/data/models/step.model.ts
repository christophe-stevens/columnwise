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

export type Step = DeriveStep | JoinStep | AggregateStep;

export function stepInputs(step: Step): StepInputRef[] {
  switch (step.type) {
    case 'derive':
    case 'aggregate':
      return [step.input];
    case 'join':
      return [step.left, step.right];
  }
}
