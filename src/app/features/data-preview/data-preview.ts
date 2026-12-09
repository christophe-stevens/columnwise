import { Component, ElementRef, computed, effect, inject, viewChild } from '@angular/core';
import { PipelineStore } from '../../data/store/pipeline-store';
import { CurrentOutput, currentOutput } from '../../data/store/current-output';
import { ColumnKind, columnKind, columnStats } from '../../data/util/column-kind';
import { buildCodebook, codebookTable } from '../../data/util/codebook';
import { WorkspaceViewService } from '../../core/workspace-view.service';
import { cellText, downloadTextFile, slugify, tableToCsv } from '../../data/util/export-helpers';
import { AnalyticsService } from '../../core/analytics.service';
import { SourceTypingService } from '../../core/source-typing.service';
import { PreviewService } from './preview.service';

const PREVIEW_ROWS = 100;

/**
 * The preview dialog: a loaded file, the result after one step, or the final result, with a
 * Codebook view of the same table. A native <dialog> (showModal) gives focus trapping and
 * Esc-to-close.
 */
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
  protected readonly preview = inject(PreviewService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  protected readonly kinds: readonly ColumnKind[] = ['number', 'date', 'text', 'category'];

  protected readonly setAsideTotal = computed(() => this.store.sources().reduce((n, s) => n + (s.quarantine?.rows.length ?? 0), 0));

  protected readonly output = computed<CurrentOutput>(() => {
    const target = this.preview.target();
    if (target?.kind === 'source') {
      const source = this.store.sources().find((s) => s.id === target.id);
      if (source) return { table: source.table, label: source.name, reason: null, sourceId: source.id };
    }
    if (target?.kind === 'stepRemoved') {
      const i = this.store.steps().findIndex((s) => s.id === target.id);
      const q = this.store.runResult().steps.get(target.id)?.quarantine;
      if (i >= 0 && q) return { table: q, label: `Set aside by step ${i + 1}`, reason: null };
    }
    if (target?.kind === 'step') {
      const i = this.store.steps().findIndex((s) => s.id === target.id);
      const ex = this.store.runResult().steps.get(target.id);
      if (i >= 0) {
        return ex && !ex.blocked
          ? { table: ex.output, label: `After step ${i + 1}`, reason: null }
          : { table: null, label: `After step ${i + 1}`, reason: ex?.error ?? `Finish setting up step ${i + 1} to see its result.` };
      }
    }
    return currentOutput(this.store.sources(), this.store.steps(), this.store.runResult());
  });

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

  constructor() {
    effect(() => {
      const el = this.dialog().nativeElement;
      if (this.preview.target() && !el.open) el.showModal();
      if (!this.preview.target() && el.open) el.close();
    });
  }

  protected downloadCodebook(): void {
    const rows = this.codebook();
    if (!rows.length) return;
    downloadTextFile(`${slugify(this.output().label)}-codebook.csv`, tableToCsv(codebookTable(rows)), 'text/csv');
    this.analytics.trackEvent('export_done', { format: 'csv', what: 'codebook' });
  }
}
