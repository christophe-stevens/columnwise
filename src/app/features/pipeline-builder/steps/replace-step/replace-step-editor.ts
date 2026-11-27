import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { PipelineStore } from '../../../../data/store/pipeline-store';
import { ReplacePair, ReplaceStep, StepInputRef } from '../../../../data/models/step.model';
import { InputOption, listAvailableInputs, resolveTable } from '../../../../data/engine/resolve-input';
import { StepPreview } from '../../step-preview';
import { InputSourcePicker } from '../input-source-picker/input-source-picker';

const MAX_AUTO_FILL_VALUES = 10;

@Component({
  selector: 'app-replace-step-editor',
  imports: [StepPreview, InputSourcePicker],
  templateUrl: './replace-step-editor.html',
  styleUrl: './replace-step-editor.css'
})
export class ReplaceStepEditor {
  readonly step = input.required<ReplaceStep>();

  private readonly store = inject(PipelineStore);

  protected readonly inputOptions = computed<InputOption[]>(() =>
    listAvailableInputs(this.store.sources(), this.store.steps(), this.step().id)
  );
  protected readonly draftInput = linkedSignal<StepInputRef>(() => this.step().input);

  protected readonly availableColumns = computed(
    () => resolveTable(this.draftInput(), this.store.sources(), this.store.runResult())?.columns.map((c) => c.name) ?? []
  );

  protected readonly draftScope = linkedSignal(() => this.step().scope);
  protected readonly draftColumn = linkedSignal(() => this.step().column);
  protected readonly draftMatchMode = linkedSignal(() => this.step().matchMode);
  protected readonly draftCaseSensitive = linkedSignal(() => this.step().caseSensitive);
  protected readonly draftPairs = linkedSignal<ReplacePair[]>(() => this.step().pairs.map((p) => ({ ...p })));

  protected readonly canLoadDistinctValues = computed(
    () => this.draftScope() === 'oneColumn' && this.draftMatchMode() === 'wholeCell' && !!this.draftColumn()
  );

  protected readonly diagnostics = computed(() => {
    const ex = this.store.runResult().steps.get(this.step().id);
    return ex?.diagnostics && 'cellsChanged' in ex.diagnostics ? ex.diagnostics.cellsChanged : null;
  });

  protected addPair(): void {
    this.draftPairs.update((list) => [...list, { from: '', to: '' }]);
  }

  protected removePair(index: number): void {
    this.draftPairs.update((list) => list.filter((_, i) => i !== index));
  }

  protected updatePair(index: number, field: 'from' | 'to', value: string): void {
    this.draftPairs.update((list) => list.map((p, i) => (i === index ? { ...p, [field]: value } : p)));
  }

  /** Reads up to the first 10 distinct raw values currently in the selected column from the
   *  live resolved input table and appends one pair per value not already present as a
   *  `from` — additive, never overwrites existing rows. */
  protected loadDistinctValues(): void {
    const table = resolveTable(this.draftInput(), this.store.sources(), this.store.runResult());
    const idx = table?.columns.findIndex((c) => c.name === this.draftColumn()) ?? -1;
    if (!table || idx === -1) return;

    const existing = new Set(this.draftPairs().map((p) => p.from));
    const distinct: string[] = [];
    for (const row of table.rows) {
      const raw = row[idx].raw;
      if (!existing.has(raw) && !distinct.includes(raw)) distinct.push(raw);
      if (distinct.length >= MAX_AUTO_FILL_VALUES) break;
    }

    this.draftPairs.update((list) => [...list, ...distinct.map((v) => ({ from: v, to: v }))]);
  }

  protected apply(): void {
    this.store.updateStep(this.step().id, {
      input: this.draftInput(),
      scope: this.draftScope(),
      column: this.draftColumn(),
      matchMode: this.draftMatchMode(),
      caseSensitive: this.draftCaseSensitive(),
      pairs: this.draftPairs().filter((p) => p.from !== '')
    });
  }
}
