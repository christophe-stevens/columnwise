import { Source } from '../models/source.model';
import { Step, StepInputRef, refKey } from '../models/step.model';
import { Table } from '../models/table.model';
import { PipelineRunResult } from '../models/pipeline.model';

export function resolveTable(
  ref: StepInputRef | undefined,
  sources: Source[],
  runResult: PipelineRunResult
): Table | null {
  if (!ref) return null;
  if (ref.kind === 'source') return sources.find((s) => s.id === ref.sourceId)?.table ?? null;
  return runResult.steps.get(ref.stepId)?.output ?? null;
}

export interface InputOption {
  ref: StepInputRef;
  label: string;
  key: string;
}

/**
 * Every source, plus every step that appears strictly before `beforeStepId` in `steps`
 * (or every step, if beforeStepId is null — used when adding a brand-new step). Restricting
 * the option list this way keeps the UI itself from ever offering a forward reference, on
 * top of XmlParserService's own rejection of one.
 */
export function listAvailableInputs(sources: Source[], steps: Step[], beforeStepId: string | null): InputOption[] {
  const sourceOptions: InputOption[] = sources.map((s) => ({
    ref: { kind: 'source', sourceId: s.id },
    label: s.name,
    key: `source:${s.id}`
  }));

  const cutoffIndex = beforeStepId === null ? steps.length : steps.findIndex((s) => s.id === beforeStepId);
  const priorSteps = cutoffIndex === -1 ? steps : steps.slice(0, cutoffIndex);

  const stepOptions: InputOption[] = priorSteps.map((s, i) => ({
    ref: { kind: 'step', stepId: s.id },
    label: s.name || `Step ${i + 1}: ${s.type}`,
    key: `step:${s.id}`
  }));

  return [...sourceOptions, ...stepOptions];
}

export function defaultInputRef(sources: Source[], steps: Step[]): StepInputRef | null {
  if (steps.length) return { kind: 'step', stepId: steps[steps.length - 1].id };
  if (sources.length) return { kind: 'source', sourceId: sources[0].id };
  return null;
}

export function refEquals(a: StepInputRef, b: StepInputRef): boolean {
  return refKey(a) === refKey(b);
}
