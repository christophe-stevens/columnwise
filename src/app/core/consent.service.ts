import { Injectable, signal } from '@angular/core';

export type ConsentChoice = 'granted' | 'denied' | null;

const STORAGE_KEY = 'columnwise.consent.analytics';

/**
 * The single source of truth for whether analytics may run — AnalyticsService reacts to
 * `choice`, never reads storage itself. `null` means "not decided yet" (show the banner);
 * it's distinct from 'denied' so a visitor who hasn't been asked isn't silently opted out
 * forever by a bug that reads an empty value as falsy.
 */
@Injectable({ providedIn: 'root' })
export class ConsentService {
  readonly choice = signal<ConsentChoice>(this.readStored());

  grant(): void {
    this.choice.set('granted');
    this.write('granted');
  }

  decline(): void {
    this.choice.set('denied');
    this.write('denied');
  }

  /** Reopens the banner (a "Cookie settings" link) without changing anything until the
   *  visitor actually picks again. */
  reset(): void {
    this.choice.set(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Private browsing / storage quota — the banner will just reappear next visit too.
    }
  }

  private readStored(): ConsentChoice {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw === 'granted' || raw === 'denied' ? raw : null;
    } catch {
      return null;
    }
  }

  private write(value: 'granted' | 'denied'): void {
    try {
      localStorage.setItem(STORAGE_KEY, value);
    } catch {
      // Degrades to asking again next visit — never crashes the choice itself.
    }
  }
}
