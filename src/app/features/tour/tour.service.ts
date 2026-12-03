import { Injectable, computed, inject, signal } from '@angular/core';
import { AnalyticsService } from '../../core/analytics.service';

export interface TourStop {
  /** id of the real element to highlight. */
  target: string;
  title: string;
  text: string;
  licence?: boolean;
}

export const TOUR_STOPS: readonly TourStop[] = [
  { target: 'tour-add-files', title: 'Add files', text: 'Add your files here: CSV, Excel, SPSS, SAS (.xpt), Stata or R. Nothing is uploaded.' },
  { target: 'tour-add-steps', title: 'Add steps', text: 'Click an action to clean your data. Each action becomes a step.' },
  { target: 'tour-pipeline', title: 'Your pipeline', text: 'Your steps, numbered, in plain words. Click a step to change it; use the arrows to reorder.' },
  { target: 'tour-download-file', title: 'Download your file', text: 'Download the result as CSV or Excel, with every row.' },
  { target: 'tour-save-pipeline', title: 'Save pipeline', text: 'Save the pipeline to rerun it on next month’s file in one click.', licence: true },
  { target: 'tour-download-pipeline', title: 'Download pipeline', text: 'Download the pipeline as a file to keep or share with a colleague.', licence: true },
  { target: 'tour-load-pipeline', title: 'Load a pipeline', text: 'Load a saved pipeline and rerun it on a new file.', licence: true }
];

export const TOUR_STORAGE_KEY = 'columnwise.tour';

/** Minimal storage surface so tests can pass a fake; every access is wrapped in try/catch
 *  because localStorage can throw (private windows, blocked site data). */
export interface TourStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function safeStorage(): TourStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

@Injectable({ providedIn: 'root' })
export class TourService {
  private readonly analytics = inject(AnalyticsService);
  private storage: TourStorage | null = safeStorage();

  readonly stops = TOUR_STOPS;
  /** Index of the current stop, or null when the tour isn't showing. */
  readonly index = signal<number | null>(null);
  readonly active = computed(() => this.index() !== null);
  readonly stop = computed(() => {
    const i = this.index();
    return i === null ? null : this.stops[i];
  });

  /** For tests. */
  useStorage(storage: TourStorage | null): void {
    this.storage = storage;
  }

  /** True until the visitor has finished or closed the tour once. */
  shouldAutoStart(): boolean {
    try {
      return !this.storage?.getItem(TOUR_STORAGE_KEY);
    } catch {
      return false; // can't remember it, so don't risk showing it on every visit
    }
  }

  start(params: Record<string, string> = {}): void {
    this.index.set(0);
    this.analytics.trackEvent('tour_started', params);
  }

  next(): void {
    const i = this.index();
    if (i === null) return;
    this.analytics.trackEvent('tour_step_completed', { step: i + 1 });
    if (i >= this.stops.length - 1) {
      this.finish('completed');
      return;
    }
    this.index.set(i + 1);
  }

  previous(): void {
    const i = this.index();
    if (i !== null && i > 0) this.index.set(i - 1);
  }

  /** Close (button or Esc). Leaves the data and pipeline exactly as they are. */
  close(): void {
    const i = this.index();
    if (i === null) return;
    this.analytics.trackEvent('tour_skipped', { step: i + 1 });
    this.finish('skipped');
  }

  private finish(outcome: 'completed' | 'skipped'): void {
    if (outcome === 'completed') this.analytics.trackEvent('tour_completed');
    this.index.set(null);
    try {
      this.storage?.setItem(TOUR_STORAGE_KEY, outcome);
    } catch {
      // Nothing to do: worst case the tour offers itself again next visit.
    }
  }
}
