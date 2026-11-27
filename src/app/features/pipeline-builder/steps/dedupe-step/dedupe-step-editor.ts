import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { PipelineStore } from '../../../../data/store/pipeline-store';
import { DedupeStep, StepInputRef } from '../../../../data/models/step.model';
import { InputOption, listAvailableInputs, resolveTable } from '../../../../data/engine/resolve-input';
import { StepPreview } from '../../step-preview';
import { InputSourcePicker } from '../input-source-picker/input-source-picker';

@Component({
  selector: 'app-dedupe-step-editor',
  imports: [StepPreview, InputSourcePicker],
  templateUrl: './dedupe-step-editor.html',
  styleUrl: './dedupe-step-editor.css'
})
export class DedupeStepEditor {
  readonly step = input.required<DedupeStep>();

  private readonly store = inject(PipelineStore);

  protected readonly inputOptions = computed<InputOption[]>(() =>
    listAvailableInputs(this.store.sources(), this.store.steps(), this.step().id)
  );
  protected readonly draftInput = linkedSignal<StepInputRef>(() => this.step().input);

  protected readonly availableColumns = computed(
    () => resolveTable(this.draftInput(), this.store.sources(), this.store.runResult())?.columns.map((c) => c.name) ?? []
  );

  protected readonly draftCompareMode = linkedSignal(() => this.step().compareMode);
  protected readonly draftColumns = linkedSignal<string[]>(() => this.step().columns);
  protected readonly draftKeep = linkedSignal(() => this.step().keep);
  protected readonly draftIgnoreCaseAndSpaces = linkedSignal(() => this.step().ignoreCaseAndSpaces);

  protected readonly diagnostics = computed(() => {
    const ex = this.store.runResult().steps.get(this.step().id);
    if (!ex || ex.blocked || !ex.diagnostics || !('removedRowCount' in ex.diagnostics)) return null;
    const outputRows = ex.output.rows.length;
    return { ...ex.diagnostics, inputRows: outputRows + ex.diagnostics.removedRowCount, outputRows };
  });

  protected toggleColumn(name: string, checked: boolean): void {
    this.draftColumns.update((list) => (checked ? [...list, name] : list.filter((c) => c !== name)));
  }

  protected apply(): void {
    this.store.updateStep(this.step().id, {
      input: this.draftInput(),
      compareMode: this.draftCompareMode(),
      columns: this.draftColumns(),
      keep: this.draftKeep(),
      ignoreCaseAndSpaces: this.draftIgnoreCaseAndSpaces()
    });
  }
}
