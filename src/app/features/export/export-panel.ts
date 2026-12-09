import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { PipelineStore } from '../../data/store/pipeline-store';
import { currentOutput } from '../../data/store/current-output';
import { downloadTextFile, downloadXlsx, slugify, tableToCsv } from '../../data/util/export-helpers';
import { Table } from '../../data/models/table.model';
import { AnalyticsService } from '../../core/analytics.service';
import { WorkspaceViewService } from '../../core/workspace-view.service';
import { PipelineRunnerService } from '../../data/engine/pipeline-runner.service';
import { TypeInferenceService } from '../../data/parsing/type-inference.service';
import { AutoTypeService } from '../../core/auto-type.service';
import { restoreSetAside } from '../../data/parsing/set-aside';

type Format = 'csv' | 'xlsx';

/** "Download your file": the file itself with no steps, or the pipeline result. */
@Component({
  selector: 'app-export-panel',
  templateUrl: './export-panel.html',
  styleUrl: './export-panel.css'
})
export class ExportPanel {
  private readonly store = inject(PipelineStore);
  private readonly analytics = inject(AnalyticsService);
  protected readonly view = inject(WorkspaceViewService);
  private readonly downloadButton = viewChild<ElementRef<HTMLButtonElement>>('downloadButton');
  private readonly askDialog = viewChild<ElementRef<HTMLDialogElement>>('askSetAside');
  private readonly runner = inject(PipelineRunnerService);
  private readonly typeInference = inject(TypeInferenceService);
  private readonly autoType = inject(AutoTypeService);

  /** Rows set aside because a value didn't fit its column type: at load, across all files, and
   *  by "Set column types" steps. Never silently left out of a download. */
  protected readonly setAsideTotal = computed(() => {
    const atLoad = this.store.sources().reduce((n, s) => n + (s.quarantine?.rows.length ?? 0), 0);
    const bySteps = this.store
      .steps()
      .filter((s) => s.type === 'setTypes')
      .reduce((n, s) => n + (this.store.runResult().steps.get(s.id)?.quarantine?.rows.length ?? 0), 0);
    return atLoad + bySteps;
  });

  protected readonly format = signal<Format>('csv');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly output = computed(() => currentOutput(this.store.sources(), this.store.steps(), this.store.runResult()));

  /** Rows a step removed on purpose (duplicates, filtered out, failed formula), kept
   *  downloadable so nothing disappears without a trace. */
  protected readonly removedTables = computed(() =>
    this.store
      .steps()
      .map((step, i) => ({ index: i + 1, ex: this.store.runResult().steps.get(step.id) }))
      .filter((s) => s.ex?.quarantine && s.ex.quarantine.rows.length > 0)
      .map((s) => ({
        index: s.index,
        table: s.ex!.quarantine!,
        what: this.store.steps()[s.index - 1]?.type === 'setTypes' ? 'set-aside' : 'removed'
      }))
  );

  constructor() {
    let first = true;
    effect(() => {
      this.view.downloadFocusTick();
      if (first) {
        first = false;
        return;
      }
      const btn = this.downloadButton()?.nativeElement;
      btn?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      btn?.focus({ preventScroll: true });
    });
  }

  private baseName(): string {
    const label = this.output().label.replace(/\.[a-z0-9]+$/i, '');
    return slugify(this.store.steps().length ? this.store.pipelineMeta().name : label);
  }

  protected download(): void {
    if (!this.output().table) return;
    if (this.setAsideTotal()) {
      this.askDialog()?.nativeElement.showModal();
      return;
    }
    void this.writeOutput(false);
  }

  /** Answer to "Include the N set-aside rows?" (default: yes). */
  protected answerSetAside(include: boolean): void {
    this.askDialog()?.nativeElement.close();
    this.analytics.trackEvent('export_with_setaside_rows', { included: include ? 'yes' : 'no', rows: this.setAsideTotal() });
    void this.writeOutput(include);
  }

  /** The result as if the set-aside rows had been kept (their values as written): files with
   *  failing columns read as text, and "Set column types" steps keeping every row. */
  private tableWithSetAside(): Table | null {
    const options = { autoType: this.autoType.enabled() };
    const sources = this.store.sources().map((s) => restoreSetAside(s, options, this.typeInference));
    const steps = this.store
      .steps()
      .map((s) => (s.type === 'setTypes' ? { ...s, columns: s.columns.map((c) => ({ name: c.name, type: 'string' as const })) } : s));
    return currentOutput(sources, steps, this.runner.run(sources, steps)).table;
  }

  private async writeOutput(includeSetAside: boolean): Promise<void> {
    const table = includeSetAside ? this.tableWithSetAside() : this.output().table;
    if (!table) return;
    this.error.set(null);
    this.busy.set(true);
    try {
      await this.write(table, this.baseName());
      this.analytics.trackEvent('export_done', { format: this.format(), steps: this.store.steps().length });
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }

  protected downloadRemoved(index: number, table: Table): void {
    downloadTextFile(`${this.baseName()}-step-${index}-removed-rows.csv`, tableToCsv(table), 'text/csv');
  }

  private async write(table: Table, name: string): Promise<void> {
    if (this.format() === 'xlsx') await downloadXlsx(`${name}.xlsx`, table);
    else downloadTextFile(`${name}.csv`, tableToCsv(table), 'text/csv');
  }
}
