import { Component, computed, effect, inject } from '@angular/core';
import { PipelineStore } from '../../data/store/pipeline-store';
import { Cardinality, DeriveStep, JoinStep, AggregateStep, SelectColumnsStep, FilterStep, ReplaceStep, DedupeStep } from '../../data/models/step.model';
import { defaultInputRef, listAvailableInputs, refEquals } from '../../data/engine/resolve-input';
import { generateId } from '../../data/util/id';
import { PendingTemplateService } from '../../core/pending-template.service';
import { shouldMaterializeTemplate } from '../../data/models/template.model';
import { StepListItem } from './step-list-item';
import { LicenseService, isLicenseUsable, FREE_PIPELINE_STEP_LIMIT } from '../license/license.service';

@Component({
  selector: 'app-pipeline-builder',
  imports: [StepListItem],
  templateUrl: './pipeline-builder.html',
  styleUrl: './pipeline-builder.css'
})
export class PipelineBuilder {
  protected readonly store = inject(PipelineStore);
  private readonly license = inject(LicenseService);
  private readonly pendingTemplate = inject(PendingTemplateService);

  protected readonly stepLimit = FREE_PIPELINE_STEP_LIMIT;

  /** Free version caps a pipeline at FREE_PIPELINE_STEP_LIMIT steps; a usable license lifts it. */
  protected readonly atFreeStepLimit = computed(
    () => !isLicenseUsable(this.license.status()) && this.store.steps().length >= FREE_PIPELINE_STEP_LIMIT
  );

  constructor() {
    // Materializes a ?template= request (see Shell + PendingTemplateService) into a real
    // step, the moment there's enough data for it to make sense — never before (a join
    // needs two genuinely different sources) and never over an in-progress pipeline.
    effect(() => {
      const kind = this.pendingTemplate.pending();
      if (!shouldMaterializeTemplate(kind, this.store.steps().length, this.store.sources().length)) return;

      switch (kind) {
        case 'merge':
          this.addJoinStep();
          break;
        case 'split':
          this.addDeriveStep();
          break;
        case 'aggregate':
          this.addAggregateStep();
          break;
        case 'key-check':
          // Strictest assertion — most likely to immediately surface a duplicate-key warning.
          this.addJoinStep('one-to-one');
          break;
        case 'dedupe':
          this.addDedupeStep();
          break;
      }
      this.pendingTemplate.clear();
    });
  }

  protected addDeriveStep(): void {
    if (this.atFreeStepLimit()) return;
    const input = defaultInputRef(this.store.sources(), this.store.steps());
    if (!input) return;
    const step: DeriveStep = {
      id: generateId(),
      type: 'derive',
      input,
      mode: 'newColumn',
      targetColumnName: 'new_column',
      expression: '',
      dropSourceColumns: [],
      quarantineOnError: true
    };
    this.store.addStep(step);
    this.store.selectedStepId.set(step.id);
  }

  protected addJoinStep(cardinality: Cardinality = 'one-to-many'): void {
    if (this.atFreeStepLimit()) return;
    const sources = this.store.sources();
    const steps = this.store.steps();
    const left = defaultInputRef(sources, steps);
    if (!left) return;
    const options = listAvailableInputs(sources, steps, null);
    const rightOption = options.find((opt) => !refEquals(opt.ref, left));

    const step: JoinStep = {
      id: generateId(),
      type: 'join',
      left,
      right: rightOption?.ref ?? left,
      leftKeys: [],
      rightKeys: [],
      cardinality,
      joinType: 'left',
      confirmed: false
    };
    this.store.addStep(step);
    this.store.selectedStepId.set(step.id);
  }

  protected addAggregateStep(): void {
    if (this.atFreeStepLimit()) return;
    const input = defaultInputRef(this.store.sources(), this.store.steps());
    if (!input) return;
    const step: AggregateStep = { id: generateId(), type: 'aggregate', input, groupBy: [], metrics: [] };
    this.store.addStep(step);
    this.store.selectedStepId.set(step.id);
  }

  protected addSelectColumnsStep(): void {
    if (this.atFreeStepLimit()) return;
    const input = defaultInputRef(this.store.sources(), this.store.steps());
    if (!input) return;
    const step: SelectColumnsStep = { id: generateId(), type: 'selectColumns', input, mode: 'drop', columns: [] };
    this.store.addStep(step);
    this.store.selectedStepId.set(step.id);
  }

  protected addFilterStep(): void {
    if (this.atFreeStepLimit()) return;
    const input = defaultInputRef(this.store.sources(), this.store.steps());
    if (!input) return;
    const step: FilterStep = {
      id: generateId(),
      type: 'filter',
      input,
      mode: 'column',
      column: '',
      operator: 'eq',
      compareValue: '',
      caseSensitive: true,
      expression: ''
    };
    this.store.addStep(step);
    this.store.selectedStepId.set(step.id);
  }

  protected addReplaceStep(): void {
    if (this.atFreeStepLimit()) return;
    const input = defaultInputRef(this.store.sources(), this.store.steps());
    if (!input) return;
    const step: ReplaceStep = {
      id: generateId(),
      type: 'replace',
      input,
      scope: 'allColumns',
      column: '',
      matchMode: 'wholeCell',
      caseSensitive: true,
      pairs: [{ from: '', to: '' }]
    };
    this.store.addStep(step);
    this.store.selectedStepId.set(step.id);
  }

  protected addDedupeStep(): void {
    if (this.atFreeStepLimit()) return;
    const input = defaultInputRef(this.store.sources(), this.store.steps());
    if (!input) return;
    // Exact-duplicate removal works immediately with no further setup, so the step is useful
    // the moment it's added; narrowing the comparison is an opt-in refinement.
    const step: DedupeStep = {
      id: generateId(),
      type: 'dedupe',
      input,
      compareMode: 'allColumns',
      columns: [],
      keep: 'first',
      ignoreCaseAndSpaces: true
    };
    this.store.addStep(step);
    this.store.selectedStepId.set(step.id);
  }
}
