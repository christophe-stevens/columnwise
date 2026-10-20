import { Component, computed, inject, signal } from '@angular/core';
import { PipelineStore } from '../../data/store/pipeline-store';
import { XmlSerializerService } from '../../data/xml/xml-serializer.service';
import { downloadTextFile, slugify, tableToCsv } from '../../data/util/export-helpers';
import { Table } from '../../data/models/table.model';
import { AnalyticsService } from '../../core/analytics.service';

@Component({
  selector: 'app-export-panel',
  templateUrl: './export-panel.html',
  styleUrl: './export-panel.css'
})
export class ExportPanel {
  private readonly store = inject(PipelineStore);
  private readonly serializer = inject(XmlSerializerService);
  private readonly analytics = inject(AnalyticsService);

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly finalTable = computed(() => this.store.runResult().finalTable);
  protected readonly rejectTables = computed(() =>
    [...this.store.runResult().steps.values()].filter((s) => s.quarantine && s.quarantine.rows.length > 0)
  );

  protected async exportXml(): Promise<void> {
    this.error.set(null);
    this.busy.set(true);
    try {
      const pipeline = this.store.toPipeline();
      const xml = await this.serializer.serialize(pipeline);
      downloadTextFile(`${slugify(pipeline.meta.name)}.pipeline.xml`, xml, 'application/xml');
      this.analytics.trackEvent('recipe_downloaded');
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }

  protected exportResultCsv(): void {
    const table = this.finalTable();
    if (!table) return;
    downloadTextFile(`${slugify(this.store.pipelineMeta().name)}-result.csv`, tableToCsv(table), 'text/csv');
  }

  protected exportRejectsCsv(stepId: string, table: Table): void {
    downloadTextFile(`${slugify(this.store.pipelineMeta().name)}-rejects-${stepId}.csv`, tableToCsv(table), 'text/csv');
  }
}
