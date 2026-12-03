import { Component, computed, inject, input } from '@angular/core';
import { PipelineStore } from '../../data/store/pipeline-store';
import { Step } from '../../data/models/step.model';
import { Table } from '../../data/models/table.model';
import { downloadTextFile, slugify, tableToCsv } from '../../data/util/export-helpers';
import { WorkspaceViewService } from '../../core/workspace-view.service';

/** Row/column counts for a step, a Preview button (opens the preview dialog on this step's
 *  result) and downloads of its result and removed rows. */
@Component({
  selector: 'app-step-preview',
  templateUrl: './step-preview.html',
  styleUrl: './step-preview.css'
})
export class StepPreview {
  readonly step = input.required<Step>();

  private readonly store = inject(PipelineStore);
  private readonly view = inject(WorkspaceViewService);

  protected readonly executed = computed(() => this.store.runResult().steps.get(this.step().id));

  protected openPreview(): void {
    this.view.openPreview({ kind: 'step', id: this.step().id });
  }

  private stepLabel(): string {
    const step = this.step();
    return step.name || step.type;
  }

  protected downloadResult(table: Table): void {
    downloadTextFile(`${slugify(this.stepLabel())}-result.csv`, tableToCsv(table), 'text/csv');
  }

  protected downloadQuarantine(table: Table): void {
    downloadTextFile(`${slugify(this.stepLabel())}-removed-rows.csv`, tableToCsv(table), 'text/csv');
  }
}
