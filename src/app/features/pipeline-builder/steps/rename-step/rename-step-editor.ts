import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { PipelineStore } from '../../../../data/store/pipeline-store';
import { RenameStep, StepInputRef } from '../../../../data/models/step.model';
import { InputOption, listAvailableInputs, resolveTable } from '../../../../data/engine/resolve-input';
import { harmonisedRenames } from '../../../../data/engine/rename.service';
import { InputSourcePicker } from '../input-source-picker/input-source-picker';

@Component({
  selector: 'app-rename-step-editor',
  imports: [InputSourcePicker],
  templateUrl: './rename-step-editor.html',
  styleUrl: './rename-step-editor.css'
})
export class RenameStepEditor {
  readonly step = input.required<RenameStep>();

  private readonly store = inject(PipelineStore);

  protected readonly inputOptions = computed<InputOption[]>(() =>
    listAvailableInputs(this.store.sources(), this.store.steps(), this.step().id)
  );
  protected readonly draftInput = linkedSignal<StepInputRef>(() => this.step().input);
  protected readonly columns = computed(
    () => resolveTable(this.draftInput(), this.store.sources(), this.store.runResult())?.columns.map((c) => c.name) ?? []
  );

  /** New name per current column name ('' = keep as is). */
  protected readonly draftNames = linkedSignal<Record<string, string>>(() =>
    Object.fromEntries(this.step().renames.filter((r) => r.from).map((r) => [r.from, r.to]))
  );

  protected setName(column: string, value: string): void {
    this.draftNames.update((m) => ({ ...m, [column]: value }));
  }

  protected harmonise(): void {
    this.draftNames.set(Object.fromEntries(harmonisedRenames(this.columns()).map((r) => [r.from, r.to])));
    this.apply();
  }

  protected apply(): void {
    const renames = Object.entries(this.draftNames())
      .filter(([from, to]) => to.trim() && to.trim() !== from)
      .map(([from, to]) => ({ from, to: to.trim() }));
    this.store.updateStep(this.step().id, { input: this.draftInput(), renames: renames.length ? renames : [{ from: '', to: '' }] });
  }
}
