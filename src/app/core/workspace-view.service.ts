import { Injectable, inject, signal } from '@angular/core';
import { EntryContextService } from './entry-context.service';

export type DataView = 'data' | 'codebook';

/** Small UI state shared across the workspace: what the data area shows, and a request to
 *  bring "Download your file" into view (the "to CSV with labels" template). */
@Injectable({ providedIn: 'root' })
export class WorkspaceViewService {
  readonly dataView = signal<DataView>(inject(EntryContextService).params.task === 'codebook' ? 'codebook' : 'data');
  readonly downloadFocusTick = signal(0);

  showCodebook(): void {
    this.dataView.set('codebook');
  }

  focusDownload(): void {
    this.downloadFocusTick.update((n) => n + 1);
  }
}
