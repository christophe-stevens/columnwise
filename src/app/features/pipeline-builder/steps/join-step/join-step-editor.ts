import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { PipelineStore } from '../../../../data/store/pipeline-store';
import { Cardinality, JoinStep, JoinType, StepInputRef } from '../../../../data/models/step.model';
import { JoinService } from '../../../../data/engine/join.service';
import { InputOption, listAvailableInputs, resolveTable } from '../../../../data/engine/resolve-input';
import { StepPreview } from '../../step-preview';

@Component({
  selector: 'app-join-step-editor',
  imports: [StepPreview],
  templateUrl: './join-step-editor.html',
  styleUrl: './join-step-editor.css'
})
export class JoinStepEditor {
  readonly step = input.required<JoinStep>();

  private readonly store = inject(PipelineStore);
  private readonly joinService = inject(JoinService);

  protected readonly inputOptions = computed<InputOption[]>(() =>
    listAvailableInputs(this.store.sources(), this.store.steps(), this.step().id)
  );

  protected readonly draftLeft = linkedSignal(() => this.step().left);
  protected readonly draftRight = linkedSignal(() => this.step().right);
  protected readonly draftLeftKeys = linkedSignal<string[]>(() => this.step().leftKeys);
  protected readonly draftRightKeys = linkedSignal<string[]>(() => this.step().rightKeys);
  protected readonly draftCardinality = linkedSignal(() => this.step().cardinality);
  protected readonly draftJoinType = linkedSignal(() => this.step().joinType);

  protected readonly leftColumns = computed(
    () => resolveTable(this.draftLeft(), this.store.sources(), this.store.runResult())?.columns.map((c) => c.name) ?? []
  );
  protected readonly rightColumns = computed(
    () => resolveTable(this.draftRight(), this.store.sources(), this.store.runResult())?.columns.map((c) => c.name) ?? []
  );

  protected readonly preMergeReport = computed(() => {
    const left = resolveTable(this.draftLeft(), this.store.sources(), this.store.runResult());
    const right = resolveTable(this.draftRight(), this.store.sources(), this.store.runResult());
    if (!left || !right || !this.draftLeftKeys().length || !this.draftRightKeys().length) return null;
    try {
      return this.joinService.analyze(left, right, this.draftLeftKeys(), this.draftRightKeys(), this.draftCardinality(), this.draftJoinType());
    } catch {
      return null;
    }
  });

  protected keyForRef(ref: StepInputRef): string {
    return ref.kind === 'source' ? `source:${ref.sourceId}` : `step:${ref.stepId}`;
  }

  private refForKey(key: string): StepInputRef {
    return this.inputOptions().find((opt) => opt.key === key)!.ref;
  }

  protected onLeftChange(key: string): void {
    this.draftLeft.set(this.refForKey(key));
    this.draftLeftKeys.set([]);
  }

  protected onRightChange(key: string): void {
    this.draftRight.set(this.refForKey(key));
    this.draftRightKeys.set([]);
  }

  protected toggleLeftKey(name: string, checked: boolean): void {
    this.draftLeftKeys.update((list) => (checked ? [...list, name] : list.filter((c) => c !== name)));
  }

  protected toggleRightKey(name: string, checked: boolean): void {
    this.draftRightKeys.update((list) => (checked ? [...list, name] : list.filter((c) => c !== name)));
  }

  protected setCardinality(value: Cardinality): void {
    this.draftCardinality.set(value);
  }

  protected setJoinType(value: JoinType): void {
    this.draftJoinType.set(value);
  }

  protected applyParams(): void {
    this.store.updateStep(this.step().id, {
      left: this.draftLeft(),
      right: this.draftRight(),
      leftKeys: this.draftLeftKeys(),
      rightKeys: this.draftRightKeys(),
      cardinality: this.draftCardinality(),
      joinType: this.draftJoinType()
    });
  }

  protected confirmAndRun(): void {
    if (!this.preMergeReport()) return;
    this.applyParams();
    this.store.updateStep(this.step().id, { confirmed: true });
  }
}
