import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { PipelineStore } from '../../../../data/store/pipeline-store';
import { AggKind, AggregateMetric, AggregateStep, CiDisplay, StepInputRef } from '../../../../data/models/step.model';
import { InputOption, listAvailableInputs, resolveTable } from '../../../../data/engine/resolve-input';
import { StepPreview } from '../../step-preview';
import { InputSourcePicker } from '../input-source-picker/input-source-picker';

const AGG_KINDS: AggKind[] = ['sum', 'count', 'countDistinct', 'mean', 'median', 'ci95'];

const AGG_KIND_LABELS: Record<AggKind, string> = {
  sum: 'sum',
  count: 'count',
  countDistinct: 'count distinct',
  mean: 'mean',
  median: 'median',
  ci95: '95% CI'
};

@Component({
  selector: 'app-aggregate-step-editor',
  imports: [StepPreview, InputSourcePicker],
  templateUrl: './aggregate-step-editor.html',
  styleUrl: './aggregate-step-editor.css'
})
export class AggregateStepEditor {
  readonly step = input.required<AggregateStep>();
  protected readonly aggKinds = AGG_KINDS;
  protected readonly aggKindLabels = AGG_KIND_LABELS;

  private readonly store = inject(PipelineStore);

  protected readonly inputOptions = computed<InputOption[]>(() =>
    listAvailableInputs(this.store.sources(), this.store.steps(), this.step().id)
  );
  protected readonly draftInput = linkedSignal<StepInputRef>(() => this.step().input);

  protected readonly availableColumns = computed(
    () => resolveTable(this.draftInput(), this.store.sources(), this.store.runResult())?.columns.map((c) => c.name) ?? []
  );

  protected readonly draftGroupBy = linkedSignal<string[]>(() => this.step().groupBy);
  protected readonly draftMetrics = linkedSignal<AggregateMetric[]>(() =>
    this.step().metrics.map((m) => ({ ...m, aggregations: [...m.aggregations] }))
  );

  protected toggleGroupBy(name: string, checked: boolean): void {
    this.draftGroupBy.update((list) => (checked ? [...list, name] : list.filter((c) => c !== name)));
  }

  protected addMetric(): void {
    const column = this.availableColumns()[0];
    if (!column) return;
    this.draftMetrics.update((list) => [...list, { column, aggregations: [] }]);
  }

  protected removeMetric(index: number): void {
    this.draftMetrics.update((list) => list.filter((_, i) => i !== index));
  }

  protected setMetricColumn(index: number, column: string): void {
    this.draftMetrics.update((list) => list.map((m, i) => (i === index ? { ...m, column } : m)));
  }

  protected toggleMetricAgg(index: number, kind: AggKind, checked: boolean): void {
    this.draftMetrics.update((list) =>
      list.map((m, i) => {
        if (i !== index) return m;
        const aggregations = checked ? [...m.aggregations, kind] : m.aggregations.filter((k) => k !== kind);
        const ciDisplay = aggregations.includes('ci95') ? (m.ciDisplay ?? 'twoColumns') : undefined;
        return { ...m, aggregations, ciDisplay };
      })
    );
  }

  protected setCiDisplay(index: number, value: CiDisplay): void {
    this.draftMetrics.update((list) => list.map((m, i) => (i === index ? { ...m, ciDisplay: value } : m)));
  }

  protected apply(): void {
    const metrics = this.draftMetrics().filter((m) => m.aggregations.length > 0);
    this.store.updateStep(this.step().id, { input: this.draftInput(), groupBy: this.draftGroupBy(), metrics });
  }
}
