import { Component, computed, inject, input, signal } from '@angular/core';
import { PipelineStore } from '../../data/store/pipeline-store';
import { Step } from '../../data/models/step.model';
import { Table } from '../../data/models/table.model';
import { downloadTextFile, slugify, tableToCsv } from '../../data/util/export-helpers';

const PREVIEW_ROW_LIMIT = 10;

/**
 * Compact by default: row/column/quarantine-count chips only. The row table itself is
 * opt-in via a toggle, rather than always rendering inline, to keep an expanded step
 * from dominating the screen.
 */
@Component({
  selector: 'app-step-preview',
  templateUrl: './step-preview.html',
  styleUrl: './step-preview.css'
})
export class StepPreview {
  readonly step = input.required<Step>();

  private readonly store = inject(PipelineStore);

  protected readonly showTable = signal(false);
  protected readonly executed = computed(() => this.store.runResult().steps.get(this.step().id));
  protected readonly previewRows = computed(() => this.executed()?.output.rows.slice(0, PREVIEW_ROW_LIMIT) ?? []);

  protected toggleTable(): void {
    this.showTable.update((v) => !v);
  }

  private stepLabel(): string {
    const step = this.step();
    return step.name || step.type;
  }

  protected downloadResult(table: Table): void {
    downloadTextFile(`${slugify(this.stepLabel())}-result.csv`, tableToCsv(table), 'text/csv');
  }

  protected downloadQuarantine(table: Table): void {
    downloadTextFile(`${slugify(this.stepLabel())}-quarantine.csv`, tableToCsv(table), 'text/csv');
  }
}
