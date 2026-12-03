import { Injectable, computed, inject, signal } from '@angular/core';
import { Source, toSourceRef } from '../models/source.model';
import { Pipeline, PipelineMeta } from '../models/pipeline.model';
import { JoinStep, Step } from '../models/step.model';
import { PipelineRunnerService } from '../engine/pipeline-runner.service';
import { generateId } from '../util/id';

/** Params that, if changed, must reset a JoinStep's confirmed flag (see updateStep). */
const JOIN_CONFIRMATION_SENSITIVE_KEYS: (keyof JoinStep)[] = [
  'left',
  'right',
  'leftKeys',
  'rightKeys',
  'cardinality',
  'joinType'
];

/**
 * Single injectable, signal-based store for the whole pipeline document (sources + steps).
 * runResult is a computed() over the runner, so any mutation here — adding a source, editing
 * a step, reordering — automatically re-runs the full pipeline; there is no separate
 * "recompute" call to remember to make.
 */
@Injectable({ providedIn: 'root' })
export class PipelineStore {
  private readonly runner = inject(PipelineRunnerService);

  readonly pipelineId = signal(generateId());
  readonly sources = signal<Source[]>([]);
  readonly steps = signal<Step[]>([]);
  readonly selectedStepId = signal<string | null>(null);
  readonly pipelineMeta = signal<PipelineMeta>({
    name: 'Untitled pipeline',
    createdAt: new Date().toISOString(),
    columnwiseVersion: '1.0.0'
  });

  readonly runResult = computed(() => this.runner.run(this.sources(), this.steps()));

  addSource(source: Source): void {
    this.sources.update((list) => [...list, source]);
  }

  /** Swaps in a re-typed version of a source (same id, so steps keep pointing at it). */
  replaceSource(source: Source): void {
    this.sources.update((list) => list.map((s) => (s.id === source.id ? source : s)));
  }

  removeSource(sourceId: string): void {
    this.sources.update((list) => list.filter((s) => s.id !== sourceId));
  }

  addStep(step: Step): void {
    this.steps.update((list) => [...list, step]);
  }

  updateStep(stepId: string, patch: Partial<Step>): void {
    this.steps.update((list) =>
      list.map((existing) => {
        if (existing.id !== stepId) return existing;
        const updated = { ...existing, ...patch } as Step;
        if (updated.type === 'join' && existing.type === 'join') {
          const paramsChanged = JOIN_CONFIRMATION_SENSITIVE_KEYS.some(
            (key) => JSON.stringify(existing[key]) !== JSON.stringify(updated[key])
          );
          if (paramsChanged) updated.confirmed = false;
        }
        return updated;
      })
    );
  }

  removeStep(stepId: string): void {
    this.steps.update((list) => list.filter((s) => s.id !== stepId));
    if (this.selectedStepId() === stepId) this.selectedStepId.set(null);
  }

  moveStepUp(stepId: string): void {
    this.steps.update((list) => swap(list, list.findIndex((s) => s.id === stepId), -1));
  }

  moveStepDown(stepId: string): void {
    this.steps.update((list) => swap(list, list.findIndex((s) => s.id === stepId), 1));
  }

  /** Bulk-replaces the whole document — used by ImportPanel once every source is reattached. */
  replaceAll(sources: Source[], steps: Step[], meta: PipelineMeta): void {
    this.sources.set(sources);
    this.steps.set(steps);
    this.pipelineMeta.set(meta);
    this.selectedStepId.set(null);
  }

  /** The exportable/saveable spec for the current document — shared by ExportPanel and SavedPipelinesPanel. */
  toPipeline(): Pipeline {
    return {
      id: this.pipelineId(),
      version: '1.0',
      meta: this.pipelineMeta(),
      sources: this.sources().map(toSourceRef),
      steps: this.steps()
    };
  }
}

function swap(list: Step[], index: number, offset: -1 | 1): Step[] {
  const target = index + offset;
  if (index === -1 || target < 0 || target >= list.length) return list;
  const copy = [...list];
  [copy[index], copy[target]] = [copy[target], copy[index]];
  return copy;
}
