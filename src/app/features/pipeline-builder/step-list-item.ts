import { Component, computed, inject, input } from '@angular/core';
import { PipelineStore } from '../../data/store/pipeline-store';
import { AggregateStep, DeriveStep, JoinStep, Step } from '../../data/models/step.model';
import { DeriveStepEditor } from './steps/derive-step/derive-step-editor';
import { JoinStepEditor } from './steps/join-step/join-step-editor';
import { AggregateStepEditor } from './steps/aggregate-step/aggregate-step-editor';

@Component({
  selector: 'app-step-list-item',
  imports: [DeriveStepEditor, JoinStepEditor, AggregateStepEditor],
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
}
