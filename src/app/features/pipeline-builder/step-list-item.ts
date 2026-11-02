import { Component, computed, inject, input } from '@angular/core';
import { PipelineStore } from '../../data/store/pipeline-store';
import { AggregateStep, DedupeStep, DeriveStep, FilterStep, JoinStep, ReplaceStep, SelectColumnsStep, Step } from '../../data/models/step.model';
import { DeriveStepEditor } from './steps/derive-step/derive-step-editor';
import { JoinStepEditor } from './steps/join-step/join-step-editor';
import { AggregateStepEditor } from './steps/aggregate-step/aggregate-step-editor';
import { SelectColumnsStepEditor } from './steps/select-columns-step/select-columns-step-editor';
import { FilterStepEditor } from './steps/filter-step/filter-step-editor';
import { ReplaceStepEditor } from './steps/replace-step/replace-step-editor';
import { DedupeStepEditor } from './steps/dedupe-step/dedupe-step-editor';

@Component({
  selector: 'app-step-list-item',
  imports: [
    DeriveStepEditor,
    JoinStepEditor,
    AggregateStepEditor,
    SelectColumnsStepEditor,
    FilterStepEditor,
    ReplaceStepEditor,
    DedupeStepEditor
  ],
  templateUrl: './step-list-item.html',
  styleUrl: './step-list-item.css'
})
export class StepListItem {
  readonly step = input.required<Step>();
  readonly index = input.required<number>();
  readonly total = input.required<number>();

  protected readonly store = inject(PipelineStore);

  protected readonly expanded = computed(() => this.store.selectedStepId() === this.step().id);
  protected readonly executedStep = computed(() => this.store.runResult().steps.get(this.step().id));

  protected toggle(): void {
    this.store.selectedStepId.set(this.expanded() ? null : this.step().id);
  }

  protected moveUp(event: Event): void {
    event.stopPropagation();
    this.store.moveStepUp(this.step().id);
  }

  protected moveDown(event: Event): void {
    event.stopPropagation();
    this.store.moveStepDown(this.step().id);
  }

  protected remove(event: Event): void {
    event.stopPropagation();
    this.store.removeStep(this.step().id);
  }

  protected summary(): string {
    const s = this.step();
    if (s.type === 'derive') return `${s.mode === 'newColumn' ? 'Create' : 'Transform'} "${s.targetColumnName || '…'}"`;
    if (s.type === 'join') return `${s.joinType} join, ${s.cardinality}`;
    if (s.type === 'selectColumns') return `${s.mode === 'keep' ? 'Keep' : 'Drop'} ${s.columns.length} column(s)`;
    if (s.type === 'filter') {
      return s.mode === 'column' ? `Keep rows where "${s.column || '…'}" ${s.operator} ${s.compareValue}` : 'Keep rows matching expression';
    }
    if (s.type === 'replace') {
      return `Replace ${s.pairs.length} value(s) in ${s.scope === 'oneColumn' ? s.column || '…' : 'all columns'}`;
    }
    if (s.type === 'dedupe') {
      if (s.compareMode === 'allColumns') return 'Remove exact duplicate rows';
      if (s.compareMode === 'onlyThese') return `Remove duplicates on ${s.columns.join(', ') || '…'}`;
      return `Remove duplicates on all columns except ${s.columns.length}`;
    }
    return s.groupBy.length ? `Group by ${s.groupBy.join(', ')}` : 'No group-by set';
  }

  protected status(): { text: string; cls: string } {
    const ex = this.executedStep();
    if (!ex) return { text: 'not run', cls: 'pending' };
    if (ex.blocked) return { text: 'blocked', cls: 'blocked' };
    return { text: `${ex.output.rows.length.toLocaleString()} rows`, cls: 'ok' };
  }

  protected asDerive(): DeriveStep {
    return this.step() as DeriveStep;
  }

  protected asJoin(): JoinStep {
    return this.step() as JoinStep;
  }

  protected asAggregate(): AggregateStep {
    return this.step() as AggregateStep;
  }

  protected asSelectColumns(): SelectColumnsStep {
    return this.step() as SelectColumnsStep;
  }

  protected asFilter(): FilterStep {
    return this.step() as FilterStep;
  }

  protected asReplace(): ReplaceStep {
    return this.step() as ReplaceStep;
  }

  protected asDedupe(): DedupeStep {
    return this.step() as DedupeStep;
  }
}
