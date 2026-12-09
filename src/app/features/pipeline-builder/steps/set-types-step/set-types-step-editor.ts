import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { PipelineStore } from '../../../../data/store/pipeline-store';
import { ColumnTypeSpec, SetTypesStep, StepInputRef } from '../../../../data/models/step.model';
import { ColumnType } from '../../../../data/models/column.model';
import { InputOption, listAvailableInputs, resolveTable } from '../../../../data/engine/resolve-input';
import { SetTypesService, mismatchSentence } from '../../../../data/engine/set-types.service';
import { SetTypesDiagnostics } from '../../../../data/models/pipeline.model';
import { formatPercent } from '../../../../data/parsing/set-aside';
import { cellText, downloadTextFile, slugify, tableToCsv } from '../../../../data/util/export-helpers';
import { InputSourcePicker } from '../input-source-picker/input-source-picker';
import { WorkspaceViewService } from '../../../../core/workspace-view.service';
import { AnalyticsService } from '../../../../core/analytics.service';

type Choice = 'keep' | ColumnType;

export const TYPE_CHOICES: readonly { value: Choice; label: string }[] = [
  { value: 'keep', label: 'Keep as is' },
  { value: 'string', label: 'Text' },
  { value: 'numeric', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'boolean', label: 'Yes / no' }
];

/** Guess → adjust by hand → Apply → see which rows don't fit and why. */
@Component({
  selector: 'app-set-types-step-editor',
  imports: [InputSourcePicker],
  templateUrl: './set-types-step-editor.html',
  styleUrl: './set-types-step-editor.css'
})
export class SetTypesStepEditor {
  readonly step = input.required<SetTypesStep>();

  private readonly store = inject(PipelineStore);
  private readonly service = inject(SetTypesService);
  private readonly view = inject(WorkspaceViewService);
  private readonly analytics = inject(AnalyticsService);
  protected readonly choices = TYPE_CHOICES;

  protected readonly inputOptions = computed<InputOption[]>(() => listAvailableInputs(this.store.sources(), this.store.steps(), this.step().id));
  protected readonly draftInput = linkedSignal<StepInputRef>(() => this.step().input);
  private readonly inputTable = computed(() => resolveTable(this.draftInput(), this.store.sources(), this.store.runResult()));

  /** Choice per column name, plus any numeric format "Guess" found for it. */
  protected readonly draft = linkedSignal<Record<string, ColumnTypeSpec>>(() => Object.fromEntries(this.step().columns.map((c) => [c.name, c])));

  protected readonly rows = computed(() => {
    const table = this.inputTable();
    if (!table) return [];
    return table.columns.map((col, i) => {
      const example = table.rows.map((r) => cellText(r[i]).trim()).find((t) => t !== '') ?? '';
      return { name: col.name, example, choice: (this.draft()[col.name]?.type ?? 'keep') as Choice };
    });
  });

  protected readonly executed = computed(() => this.store.runResult().steps.get(this.step().id));
  protected readonly summary = computed(() => {
    const ex = this.executed();
    if (!ex || ex.blocked || !this.step().columns.length) return null;
    const d = ex.diagnostics as SetTypesDiagnostics | undefined;
    const setAside = d?.setAsideRowCount ?? 0;
    const total = setAside + ex.output.rows.length;
    return {
      setAside,
      line: setAside
        ? `${setAside.toLocaleString('en-GB')} row${setAside === 1 ? '' : 's'} (${formatPercent(setAside, total)}) set aside, ${ex.output.rows.length.toLocaleString('en-GB')} kept.`
        : `All ${total.toLocaleString('en-GB')} rows fit their column type.`,
      reasons: (d?.mismatches ?? []).map(mismatchSentence)
    };
  });

  protected guess(): void {
    const table = this.inputTable();
    if (!table) return;
    this.draft.set(Object.fromEntries(this.service.guess(table).map((s) => [s.name, s])));
  }

  protected setChoice(column: string, choice: Choice): void {
    this.draft.update((d) => {
      const next = { ...d };
      if (choice === 'keep') delete next[column];
      else next[column] = { ...(d[column]?.type === choice ? d[column] : {}), name: column, type: choice };
      return next;
    });
  }

  protected apply(): void {
    const order = this.inputTable()?.columns.map((c) => c.name) ?? [];
    const columns = order.map((name) => this.draft()[name]).filter((c): c is ColumnTypeSpec => !!c);
    this.store.updateStep(this.step().id, { input: this.draftInput(), columns });
    this.analytics.trackEvent('column_type_changed', { what: 'step', steps: columns.length });
  }

  protected previewSetAside(): void {
    this.view.openPreview({ kind: 'stepRemoved', id: this.step().id });
  }

  protected downloadSetAside(): void {
    const q = this.executed()?.quarantine;
    if (q?.rows.length) downloadTextFile(`${slugify(this.store.pipelineMeta().name)}-set-aside-rows.csv`, tableToCsv(q), 'text/csv');
  }
}
