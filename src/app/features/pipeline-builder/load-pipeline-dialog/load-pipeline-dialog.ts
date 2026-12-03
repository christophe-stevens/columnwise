import { Component, ElementRef, effect, inject, viewChild } from '@angular/core';
import { LoadPipelineService } from '../load-pipeline.service';
import { SavedPipelinesPanel } from '../../saved-pipelines/saved-pipelines-panel';
import { ImportPanel } from '../../export/import-panel';

/** "Load a pipeline": pick a saved one or a downloaded .xml, reattach files, rerun. The
 *  reattach and rerun flow is ImportPanel's, unchanged. */
@Component({
  selector: 'app-load-pipeline-dialog',
  imports: [SavedPipelinesPanel, ImportPanel],
  template: `
    <dialog #dialog class="load-dialog" aria-labelledby="load-heading" (close)="service.close()">
      <form method="dialog" class="load-close"><button type="submit" class="btn-text">Close</button></form>
      <h2 id="load-heading">Load a pipeline</h2>
      <app-saved-pipelines-panel />
      <app-import-panel />
    </dialog>
  `,
  styles: `
    .load-dialog { width: min(760px, calc(100vw - 2rem)); max-height: calc(100vh - 2rem); border: none; border-radius: 14px; padding: 1.25rem; box-shadow: 0 20px 60px rgba(16, 27, 61, 0.35); }
    .load-dialog::backdrop { background: rgba(16, 27, 61, 0.55); }
    .load-dialog h2 { margin-top: 0; }
    .load-close { float: right; margin: 0; }
  `
})
export class LoadPipelineDialog {
  protected readonly service = inject(LoadPipelineService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    effect(() => {
      const el = this.dialog().nativeElement;
      if (this.service.isOpen() && !el.open) el.showModal();
      if (!this.service.isOpen() && el.open) el.close();
    });
  }
}
