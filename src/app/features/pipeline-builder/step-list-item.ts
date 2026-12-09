import { Component, computed, inject, input } from '@angular/core';
import { PipelineStore } from '../../data/store/pipeline-store';
import { AggregateStep, DedupeStep, DeriveStep, FilterStep, JoinStep, RenameStep, ReplaceStep, SetTypesStep, SelectColumnsStep, Step, StepInputRef } from '../../data/models/step.model';
import { RenameStepEditor } from './steps/rename-step/rename-step-editor';
import { SetTypesStepEditor } from './steps/set-types-step/set-types-step-editor';
import { describeStep } from './step-description';
import { WorkspaceViewService } from '../../core/workspace-view.service';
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
    DedupeStepEditor,
    RenameStepEditor,
    SetTypesStepEditor
  ],
  templateUrl: './step-list-item.html',
  styleUrl: './step-list-item.css'
})
export class StepListItem {
  readonly step = input.required<Step>();
  readonly index = input.required<number>();
  readonly total = input.required<number>();

  protected readonly store = inject(PipelineStore);
  private readonly view = inject(WorkspaceViewService);

  protected openPreview(event: Event): void {
    event.stopPropagation();
    this.view.openPreview({ kind: 'step', id: this.step().id });
  }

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

  protected readonly description = computed(() => {
    const d = describeStep(this.step(), this.executedStep(), { refLabel: (ref) => this.refLabel(ref) });
    // A step held up by an earlier one says so on its collapsed line too.
    const error = this.executedStep()?.error;
    return !d.result && error ? { ...d, result: error } : d;
  });

  private refLabel(ref: StepInputRef): string {
    if (ref.kind === 'source') return this.store.sources().find((src) => src.id === ref.sourceId)?.name ?? 'a file';
    const i = this.store.steps().findIndex((st) => st.id === ref.stepId);
    return i >= 0 ? `the result of step ${i + 1}` : 'an earlier step';
  }

  protected readonly state = computed(() => {
    const ex = this.executedStep();
    if (this.description().needsSetup) return 'setup';
    if (ex?.error) return 'blocked';
    return 'ok';
  });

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

  protected asSetTypes(): SetTypesStep {
    return this.step() as SetTypesStep;
  }

  protected asRename(): RenameStep {
    return this.step() as RenameStep;
  }

  protected asDedupe(): DedupeStep {
    return this.step() as DedupeStep;
  }
}
