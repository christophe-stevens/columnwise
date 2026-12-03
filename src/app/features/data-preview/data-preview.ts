import { Component, computed, inject } from '@angular/core';
import { PipelineStore } from '../../data/store/pipeline-store';
import { currentOutput } from '../../data/store/current-output';
import { ColumnKind, columnKind, columnStats } from '../../data/util/column-kind';
import { buildCodebook, codebookTable } from '../../data/util/codebook';
import { WorkspaceViewService } from '../../core/workspace-view.service';
import { downloadTextFile, slugify, tableToCsv } from '../../data/util/export-helpers';
import { AnalyticsService } from '../../core/analytics.service';

const PREVIEW_ROWS = 100;

/** The data itself, front and centre: the file, or the pipeline result (or the selected
 *  step's output), with a Codebook view of the same table. */
@Component({
  selector: 'app-data-preview',
  templateUrl: './data-preview.html',
  styleUrl: './data-preview.css'
})
export class DataPreview {
  private readonly store = inject(PipelineStore);
  protected readonly view = inject(WorkspaceViewService);
  private readonly analytics = inject(AnalyticsService);

  protected readonly output = computed(() =>
    currentOutput(this.store.sources(), this.store.steps(), this.store.runResult(), this.store.selectedStepId())
  );

  protected readonly columns = computed(() => {
    const table = this.output().table;
    if (!table) return [];
    return table.columns.map((col, i) => ({ name: col.name, label: col.label ?? '', kind: columnKind(col, columnStats(table, i)) as ColumnKind }));
  });

  protected readonly rows = computed(() => this.output().table?.rows.slice(0, PREVIEW_ROWS) ?? []);
  protected readonly codebook = computed(() => {
    const table = this.output().table;
    return table && this.view.dataView() === 'codebook' ? buildCodebook(table) : [];
  });

  protected cell(value: unknown): string {
    return value === null || value === undefined ? '' : String(value);
  }

  protected downloadCodebook(): void {
    const rows = this.codebook();
    if (!rows.length) return;
    downloadTextFile(`${slugify(this.output().label)}-codebook.csv`, tableToCsv(codebookTable(rows)), 'text/csv');
    this.analytics.trackEvent('export_done', { format: 'csv', what: 'codebook' });
  }
}
