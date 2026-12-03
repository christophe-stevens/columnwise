import { Injectable, inject, signal } from '@angular/core';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { filter } from 'rxjs';
import { PipelineStore } from '../data/store/pipeline-store';

/**
 * Makes a new release reach returning visitors on this visit, not the next one. Without it the
 * service worker keeps serving the cached previous version until a later navigation (a
 * returning visitor arriving from a new landing page would see the old workspace).
 *
 * New version ready and nothing loaded yet: reload at once (nothing to lose). Files already
 * open: never yank them away; show a "Reload" bar instead.
 */
@Injectable({ providedIn: 'root' })
export class AppUpdateService {
  private readonly sw = inject(SwUpdate, { optional: true });
  private readonly store = inject(PipelineStore);

  readonly updateReady = signal(false);
  /** Overridable in tests. */
  reload: () => void = () => location.reload();

  start(): void {
    if (!this.sw?.isEnabled) return;
    this.sw.versionUpdates.pipe(filter((e): e is VersionReadyEvent => e.type === 'VERSION_READY')).subscribe(() => this.onVersionReady());
    void this.sw.checkForUpdate().catch(() => undefined); // offline: try again next visit
  }

  onVersionReady(): void {
    if (this.store.sources().length) {
      this.updateReady.set(true);
      return;
    }
    void this.applyNow();
  }

  async applyNow(): Promise<void> {
    try {
      await this.sw?.activateUpdate();
    } finally {
      this.reload();
    }
  }
}
