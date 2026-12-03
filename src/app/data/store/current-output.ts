import { Source } from '../models/source.model';
import { Step } from '../models/step.model';
import { PipelineRunResult } from '../models/pipeline.model';
import { Table } from '../models/table.model';

export interface CurrentOutput {
  table: Table | null;
  /** "Pipeline result", "After step 2", or the file name. */
  label: string;
  /** Why there's no table, in plain words, when table is null. */
  reason: string | null;
  /** Set when the table shown is a loaded file itself (so its type badges can be changed). */
  sourceId?: string;
}

/**
 * What the workspace shows and downloads. With no steps that's the file itself (so "convert"
 * is just: load, download). With steps it's the pipeline result, or a selected step's output
 * for the preview.
 */
export function currentOutput(sources: Source[], steps: Step[], run: PipelineRunResult, selectedStepId: string | null = null): CurrentOutput {
  if (selectedStepId) {
    const i = steps.findIndex((s) => s.id === selectedStepId);
    const ex = run.steps.get(selectedStepId);
    if (i >= 0 && ex && !ex.blocked) return { table: ex.output, label: `After step ${i + 1}`, reason: null };
  }
  if (steps.length) {
    if (run.finalTable) return { table: run.finalTable, label: 'Pipeline result', reason: null };
    const firstStuck = steps.findIndex((s) => run.steps.get(s.id)?.blocked);
    return { table: null, label: 'Pipeline result', reason: `Finish setting up step ${(firstStuck >= 0 ? firstStuck : steps.length - 1) + 1} to see the result.` };
  }
  const last = sources[sources.length - 1];
  return last ? { table: last.table, label: last.name, reason: null, sourceId: last.id } : { table: null, label: '', reason: 'Add a file to see your data.' };
}
