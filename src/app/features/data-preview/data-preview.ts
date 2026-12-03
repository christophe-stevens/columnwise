import { Component, computed, inject } from '@angular/core';
import { PipelineStore } from '../../data/store/pipeline-store';
import { currentOutput } from '../../data/store/current-output';
import { ColumnKind, columnKind, columnStats } from '../../data/util/column-kind';
import { buildCodebook, codebookTable } from '../../data/util/codebook';
import { WorkspaceViewService } from '../../core/workspace-view.service';
import { cellText, downloadTextFile, slugify, tableToCsv } from '../../data/util/export-helpers';
import { AnalyticsService } from '../../core/analytics.service';
import { SourceTypingService } from '../../core/source-typing.service';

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
  protected readonly typing = inject(SourceTypingService);
  protected readonly kinds: readonly ColumnKind[] = ['number', 'date', 'text', 'category'];

  protected readonly setAsideTotal = computed(() => this.store.sources().reduce((n, s) => n + (s.quarantine?.rows.length ?? 0), 0));

  protected readonly output = computed(() =>
    currentOutput(this.store.sources(), this.store.steps(), this.store.runResult(), this.store.selectedStepId())
  );

  protected readonly columns = computed(() => {
    const table = this.output().table;
    if (!table) return [];
    const sourceId = this.output().sourceId;
    return table.columns.map((col, i) => ({
      name: col.name,
      label: col.label ?? '',
      kind: (this.typing.kindOverride(sourceId, col.name) ?? columnKind(col, columnStats(table, i))) as ColumnKind
    }));
  });

  protected readonly rows = computed(() => this.output().table?.rows.slice(0, PREVIEW_ROWS) ?? []);
  protected readonly codebook = computed(() => {
    const table = this.output().table;
    return table && this.view.dataView() === 'codebook' ? buildCodebook(table) : [];
  });

  protected readonly cellText = cellText;

  protected downloadCodebook(): void {
    const rows = this.codebook();
    if (!rows.length) return;
    downloadTextFile(`${slugify(this.output().label)}-codebook.csv`, tableToCsv(codebookTable(rows)), 'text/csv');
    this.analytics.trackEvent('export_done', { format: 'csv', what: 'codebook' });
  }
}
