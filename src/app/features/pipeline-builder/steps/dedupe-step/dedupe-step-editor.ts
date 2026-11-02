import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { PipelineStore } from '../../../../data/store/pipeline-store';
import { DedupeStep } from '../../../../data/models/step.model';
import { resolveTable } from '../../../../data/engine/resolve-input';
import { StepPreview } from '../../step-preview';

@Component({
  selector: 'app-dedupe-step-editor',
  imports: [StepPreview],
  templateUrl: './dedupe-step-editor.html',
  styleUrl: './dedupe-step-editor.css'
})
export class DedupeStepEditor {
  readonly step = input.required<DedupeStep>();

  private readonly store = inject(PipelineStore);

  protected readonly availableColumns = computed(
    () => resolveTable(this.step().input, this.store.sources(), this.store.runResult())?.columns.map((c) => c.name) ?? []
  );

  protected readonly draftCompareMode = linkedSignal(() => this.step().compareMode);
  protected readonly draftColumns = linkedSignal<string[]>(() => this.step().columns);
  protected readonly draftKeep = linkedSignal(() => this.step().keep);

  protected readonly diagnostics = computed(() => {
    const ex = this.store.runResult().steps.get(this.step().id);
    return ex?.diagnostics && 'removedRowCount' in ex.diagnostics ? ex.diagnostics : null;
  });

  protected toggleColumn(name: string, checked: boolean): void {
    this.draftColumns.update((list) => (checked ? [...list, name] : list.filter((c) => c !== name)));
  }

  protected apply(): void {
    this.store.updateStep(this.step().id, {
      compareMode: this.draftCompareMode(),
      columns: this.draftColumns(),
      keep: this.draftKeep()
    });
  }
}
