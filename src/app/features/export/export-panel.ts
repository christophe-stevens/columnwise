import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { PipelineStore } from '../../data/store/pipeline-store';
import { currentOutput } from '../../data/store/current-output';
import { downloadTextFile, downloadXlsx, slugify, tableToCsv } from '../../data/util/export-helpers';
import { Table } from '../../data/models/table.model';
import { AnalyticsService } from '../../core/analytics.service';
import { WorkspaceViewService } from '../../core/workspace-view.service';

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
  private readonly view = inject(WorkspaceViewService);
  private readonly downloadButton = viewChild<ElementRef<HTMLButtonElement>>('downloadButton');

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
      .map((s) => ({ index: s.index, table: s.ex!.quarantine! }))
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

  protected async download(): Promise<void> {
    const table = this.output().table;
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
