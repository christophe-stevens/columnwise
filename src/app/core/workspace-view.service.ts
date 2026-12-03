import { Injectable, inject, signal } from '@angular/core';
import { EntryContextService } from './entry-context.service';
import { PreviewService, PreviewTarget } from '../features/data-preview/preview.service';

export type DataView = 'data' | 'codebook';

/** Small UI state shared across the workspace: which view the preview dialog opens on, and a
 *  request to bring "Download your file" into view (the "to CSV with labels" template). */
@Injectable({ providedIn: 'root' })
export class WorkspaceViewService {
  readonly dataView = signal<DataView>(inject(EntryContextService).params.task === 'codebook' ? 'codebook' : 'data');
  readonly downloadFocusTick = signal(0);
  private readonly preview = inject(PreviewService);

  /** "Generate codebook": the preview dialog, on its Codebook view, for the current result. */
  showCodebook(): void {
    this.dataView.set('codebook');
    this.preview.open({ kind: 'result' });
  }

  /** A "Preview" button: the dialog on its Data view. */
  openPreview(target: PreviewTarget): void {
    this.dataView.set('data');
    this.preview.open(target);
  }

  focusDownload(): void {
    this.downloadFocusTick.update((n) => n + 1);
  }
}
