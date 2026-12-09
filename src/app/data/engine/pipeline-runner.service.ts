import { Injectable } from '@angular/core';
import { Table } from '../models/table.model';
import { Source } from '../models/source.model';
import { Step, refKey, stepInputs } from '../models/step.model';
import { ExecutedStep, PipelineRunResult, StepDiagnostics } from '../models/pipeline.model';
import { DeriveService } from './derive.service';
import { JoinService } from './join.service';
import { AggregateService } from './aggregate.service';
import { SelectColumnsService } from './select-columns.service';
import { FilterService } from './filter.service';
import { ReplaceService } from './replace.service';
import { DedupeService, comparedColumnIndexes } from './dedupe.service';
import { RenameService } from './rename.service';
import { SetTypesService } from './set-types.service';

interface StepRunOutcome {
  output: Table;
  diagnostics?: StepDiagnostics;
  quarantine?: Table;
  blocked?: boolean;
  error?: string;
}

/**
 * Walks a pipeline's steps in order and executes each against its resolved input(s), full
 * recompute every time (no incremental/memoized recompute in v1).
 * A step whose input is missing, blocked, or fails to run is marked blocked with a specific
 * error rather than throwing; every step downstream of a blocked step is blocked too.
 */
@Injectable({ providedIn: 'root' })
export class PipelineRunnerService {
  constructor(
    private readonly deriveService: DeriveService,
    private readonly joinService: JoinService,
    private readonly aggregateService: AggregateService,
    private readonly selectColumnsService: SelectColumnsService,
    private readonly filterService: FilterService,
    private readonly replaceService: ReplaceService,
    private readonly dedupeService: DedupeService,
    private readonly renameService: RenameService = new RenameService(),
    private readonly setTypesService: SetTypesService | null = null
  ) {}

  run(sources: Source[], steps: Step[]): PipelineRunResult {
    const tables = new Map<string, Table>();
    for (const source of sources) tables.set(`source:${source.id}`, source.table);

    const executed = new Map<string, ExecutedStep>();
    const blockedStepIds = new Set<string>();

    for (const step of steps) {
      const unresolvedInput = stepInputs(step).find((ref) => {
        const key = refKey(ref);
        if (!tables.has(key)) return true;
        return ref.kind === 'step' && blockedStepIds.has(ref.stepId);
      });

      if (unresolvedInput) {
        blockedStepIds.add(step.id);
        executed.set(step.id, {
          stepId: step.id,
          output: emptyTable(),
          blocked: true,
          error:
            unresolvedInput.kind === 'step'
              ? 'Waiting for an earlier step: finish setting it up first.'
              : 'The file this step uses has been removed. Choose another input.'
        });
        continue;
      }

      try {
        const outcome = this.runStep(step, tables);
        tables.set(`step:${step.id}`, outcome.output);
        if (outcome.blocked) blockedStepIds.add(step.id);
        executed.set(step.id, {
          stepId: step.id,
          output: outcome.output,
          diagnostics: outcome.diagnostics,
          quarantine: outcome.quarantine,
          blocked: outcome.blocked,
          error: outcome.error
        });
      } catch (e) {
        blockedStepIds.add(step.id);
        executed.set(step.id, { stepId: step.id, output: emptyTable(), blocked: true, error: (e as Error).message });
      }
    }

    const lastStep = steps[steps.length - 1];
    const lastExecuted = lastStep ? executed.get(lastStep.id) : undefined;
    const finalTable = lastExecuted && !lastExecuted.blocked ? lastExecuted.output : null;

    return { steps: executed, finalTable };
  }

  private runStep(step: Step, tables: Map<string, Table>): StepRunOutcome {
    if (step.type === 'derive') {
      const input = tables.get(refKey(step.input))!;
      if (!step.expression.trim()) {
        // Not a real error — a freshly-added derive step just hasn't had an expression
        // typed into it yet. Block downstream steps without surfacing a parse-error banner.
        return { output: emptyTable(), blocked: true };
      }
      const result = this.deriveService.execute(input, step);
      return {
        output: result.output,
        quarantine: result.quarantine,
        diagnostics: { quarantinedRowCount: result.quarantine.rows.length }
      };
    }

    if (step.type === 'join') {
      const left = tables.get(refKey(step.left))!;
      const right = tables.get(refKey(step.right))!;
      const diagnostics = this.joinService.analyze(
        left,
        right,
        step.leftKeys,
        step.rightKeys,
        step.cardinality,
        step.joinType
      );

      if (!step.confirmed) {
        return {
          output: emptyTable(),
          diagnostics,
          blocked: true,
          error: 'Awaiting confirmation of the pre-merge report before this join runs.'
        };
      }

      const output = this.joinService.execute(left, right, step.leftKeys, step.rightKeys, step.joinType);
      return { output, diagnostics };
    }

    if (step.type === 'selectColumns') {
      const input = tables.get(refKey(step.input))!;
      const output = this.selectColumnsService.execute(input, step);
      return { output };
    }

    if (step.type === 'filter') {
      const input = tables.get(refKey(step.input))!;
      const unconfigured = step.mode === 'column' ? !step.column : !step.expression.trim();
      if (unconfigured) return { output: emptyTable(), blocked: true };
      const result = this.filterService.execute(input, step);
      return {
        output: result.output,
        quarantine: result.excluded,
        diagnostics: { excludedRowCount: result.excluded.rows.length }
      };
    }

    if (step.type === 'replace') {
      const input = tables.get(refKey(step.input))!;
      const unconfigured = !step.pairs.length || (step.scope === 'oneColumn' && !step.column);
      if (unconfigured) return { output: emptyTable(), blocked: true };
      const result = this.replaceService.execute(input, step);
      return { output: result.output, diagnostics: { cellsChanged: result.cellsChanged } };
    }

    if (step.type === 'dedupe') {
      const input = tables.get(refKey(step.input))!;
      // "Only these" with nothing ticked (or "all except" with everything ticked) compares no
      // columns, which would collapse the whole table into one row — treat it as unconfigured.
      if (input.columns.length && !comparedColumnIndexes(input, step).length) return { output: emptyTable(), blocked: true };
      const result = this.dedupeService.execute(input, step);
      return {
        output: result.output,
        quarantine: result.removed,
        diagnostics: {
          removedRowCount: result.removed.rows.length,
          duplicateGroupCount: result.duplicateGroupCount,
          blankKeyRowCount: result.blankKeyRowCount
        }
      };
    }

    if (step.type === 'setTypes') {
      const input = tables.get(refKey(step.input))!;
      if (!step.columns.length) return { output: emptyTable(), blocked: true };
      const result = (this.setTypesService ?? new SetTypesService()).execute(input, step);
      return {
        output: result.output,
        quarantine: result.setAside,
        diagnostics: { setAsideRowCount: result.setAside.rows.length, mismatches: result.mismatches }
      };
    }

    if (step.type === 'rename') {
      const input = tables.get(refKey(step.input))!;
      const result = this.renameService.execute(input, step);
      return { output: result.output, diagnostics: { renamedCount: result.renamedCount } };
    }

    // aggregate
    const input = tables.get(refKey(step.input))!;
    const output = this.aggregateService.execute(input, step.groupBy, step.metrics);
    return { output };
  }
}

function emptyTable(): Table {
  return { columns: [], rows: [] };
}
