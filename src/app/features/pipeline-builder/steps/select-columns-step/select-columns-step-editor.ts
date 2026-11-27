import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { PipelineStore } from '../../../../data/store/pipeline-store';
import { SelectColumnsStep, StepInputRef } from '../../../../data/models/step.model';
import { InputOption, listAvailableInputs, resolveTable } from '../../../../data/engine/resolve-input';
import { StepPreview } from '../../step-preview';
import { InputSourcePicker } from '../input-source-picker/input-source-picker';

@Component({
  selector: 'app-select-columns-step-editor',
  imports: [StepPreview, InputSourcePicker],
  templateUrl: './select-columns-step-editor.html',
  styleUrl: './select-columns-step-editor.css'
})
export class SelectColumnsStepEditor {
  readonly step = input.required<SelectColumnsStep>();

  private readonly store = inject(PipelineStore);

  protected readonly inputOptions = computed<InputOption[]>(() =>
    listAvailableInputs(this.store.sources(), this.store.steps(), this.step().id)
  );
  protected readonly draftInput = linkedSignal<StepInputRef>(() => this.step().input);

  protected readonly availableColumns = computed(
    () => resolveTable(this.draftInput(), this.store.sources(), this.store.runResult())?.columns.map((c) => c.name) ?? []
  );

  protected readonly draftMode = linkedSignal(() => this.step().mode);
  protected readonly draftColumns = linkedSignal<string[]>(() => this.step().columns);

  protected toggleColumn(name: string, checked: boolean): void {
    this.draftColumns.update((list) => (checked ? [...list, name] : list.filter((c) => c !== name)));
  }

  protected apply(): void {
    this.store.updateStep(this.step().id, { input: this.draftInput(), mode: this.draftMode(), columns: this.draftColumns() });
  }
}
