import { SourceRef } from './source.model';
import { Step } from './step.model';
import { Table } from './table.model';

export interface PipelineMeta {
  name: string;
  createdAt: string;
  columnwiseVersion: string;
}

export interface Pipeline {
  id: string;
  version: string;
  meta: PipelineMeta;
  /** Declared shape only — actual row data is reattached by the user at import time. */
  sources: SourceRef[];
  steps: Step[];
}

export interface JoinDiagnostics {
  cardinalityHolds: boolean;
  cardinalityWarning: string | null;
  expectedOutputRowCount: number;
  unmatchedLeftRowCount: number;
  unmatchedRightRowCount: number;
  matchedPairs: number;
}

export interface DeriveDiagnostics {
  quarantinedRowCount: number;
}

export interface FilterDiagnostics {
  excludedRowCount: number;
}

export interface ReplaceDiagnostics {
  cellsChanged: number;
}

export interface DedupeDiagnostics {
  /** Rows removed as duplicates (kept inspectable in the step's quarantine slot). */
  removedRowCount: number;
  /** Distinct row identities that occurred more than once. */
  duplicateGroupCount: number;
  /** Rows kept as-is because a key column was blank (only-these-columns mode). */
  blankKeyRowCount: number;
}

export interface SetTypesDiagnostics {
  setAsideRowCount: number;
  mismatches: import('../engine/set-types.service').TypeMismatch[];
}

export interface RenameDiagnostics {
  renamedCount: number;
}

export type StepDiagnostics =
  | SetTypesDiagnostics
  | RenameDiagnostics
  | JoinDiagnostics
  | DeriveDiagnostics
  | FilterDiagnostics
  | ReplaceDiagnostics
  | DedupeDiagnostics;

export interface ExecutedStep {
  stepId: string;
  output: Table;
  diagnostics?: StepDiagnostics;
  /** Rows excluded by this step, kept inspectable rather than silently dropped: derive (the
   *  expression failed to evaluate, when quarantineOnError is set), filter (the row didn't
   *  match) or dedupe (the row duplicated the one that was kept). */
  quarantine?: Table;
  /** Set when this step (or an upstream step it depends on) could not run. */
  error?: string;
  blocked?: boolean;
}

export interface PipelineRunResult {
  /** Keyed by step id. */
  steps: Map<string, ExecutedStep>;
  /** The output table of the last step in pipeline order, if any ran successfully. */
  finalTable: Table | null;
}
