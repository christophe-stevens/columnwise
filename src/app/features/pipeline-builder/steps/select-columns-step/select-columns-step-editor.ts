import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { PipelineStore } from '../../../../data/store/pipeline-store';
import { SelectColumnsStep } from '../../../../data/models/step.model';
import { resolveTable } from '../../../../data/engine/resolve-input';
import { StepPreview } from '../../step-preview';

@Component({
  selector: 'app-select-columns-step-editor',
  imports: [StepPreview],
  templateUrl: './select-columns-step-editor.html',
  styleUrl: './select-columns-step-editor.css'
})
export class SelectColumnsStepEditor {
  readonly step = input.required<SelectColumnsStep>();

  private readonly store = inject(PipelineStore);

  protected readonly availableColumns = computed(
    () => resolveTable(this.step().input, this.store.sources(), this.store.runResult())?.columns.map((c) => c.name) ?? []
  );

  protected readonly draftMode = linkedSignal(() => this.step().mode);
  protected readonly draftColumns = linkedSignal<string[]>(() => this.step().columns);

  protected toggleColumn(name: string, checked: boolean): void {
    this.draftColumns.update((list) => (checked ? [...list, name] : list.filter((c) => c !== name)));
  }

  protected apply(): void {
    this.store.updateStep(this.step().id, { mode: this.draftMode(), columns: this.draftColumns() });
  }
}
