import { Injectable, signal } from '@angular/core';

export type ConsentChoice = 'granted' | 'denied' | null;

const STORAGE_KEY = 'columnwise.consent.analytics';

type ConsentState = 'granted' | 'denied';
function consentUpdate(state: ConsentState): Record<string, ConsentState> {
  return { ad_storage: state, analytics_storage: state, ad_user_data: state, ad_personalization: state };
}

/**
 * The single source of truth for the visitor's cookie choice, and the only place that sends
 * Google Consent Mode v2 *updates*. The tag itself, and the all-'denied' defaults that run
 * before it fires, live in the inline snippet in src/index.html (tools/site/gtag-head.html),
 * which also restores an already-granted choice on page load. `null` means "not decided yet"
 * (show the banner); it's distinct from 'denied' so a visitor who hasn't been asked isn't
 * silently opted out forever by a bug that reads an empty value as falsy.
 */
@Injectable({ providedIn: 'root' })
export class ConsentService {
  readonly choice = signal<ConsentChoice>(this.readStored());

  grant(): void {
    this.choice.set('granted');
    this.write('granted');
    this.sendUpdate('granted');
  }

  decline(): void {
    this.choice.set('denied');
    this.write('denied');
    this.sendUpdate('denied');
  }

  /** Reopens the banner (a "Cookie settings" link). Falls back to the denied defaults until
   *  the visitor actually picks again. */
  reset(): void {
    this.choice.set(null);
    this.sendUpdate('denied');
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Private browsing / storage quota: the banner will just reappear next visit too.
    }
  }

  private sendUpdate(state: ConsentState): void {
    if (typeof window.gtag === 'function') window.gtag('consent', 'update', consentUpdate(state));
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
      // Degrades to asking again next visit; never crashes the choice itself.
    }
  }
}
