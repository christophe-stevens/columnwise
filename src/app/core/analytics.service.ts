import { Injectable } from '@angular/core';
import { ConsentService } from './consent.service';

const GA_MEASUREMENT_ID = 'G-8558LPNWJY';

/**
 * Fixed allowlist of event names — the point of a union type here, not just documentation,
 * is that trackEvent() cannot be called with an arbitrary string. A file name, column name
 * or row count can never flow through this API, even by accident; only these generic,
 * no-data signals can.
 */
export type AnalyticsEvent =
  | 'workspace_opened'
  | 'task_picked'
  | 'sample_data_loaded'
  | 'recipe_downloaded'
  | 'recipe_saved'
  | 'license_purchase_clicked'
  | 'license_key_activated'
  | 'pwa_installed'
  | 'begin_checkout';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

/**
 * No network request to Google happens until ConsentService.choice() is 'granted' — gtag.js
 * is only injected on that transition, not loaded upfront with Consent Mode merely gating
 * storage. Declining, or never answering the banner, means this service never touches the
 * network at all.
 *
 * Deliberately no effect()/reactivity here (this is a plain constructor-injected service, not
 * a component — see xlsx-loader.service.ts etc. for why: it keeps `new AnalyticsService(new
 * ConsentService())` enough for a unit test, no TestBed required). The constructor covers a
 * returning visitor who already granted consent on a prior visit; onConsentGranted() covers
 * the other case — ConsentBanner calls it right after a fresh grant() in the same tick.
 */
@Injectable({ providedIn: 'root' })
export class AnalyticsService {
  private loaded = false;

  constructor(private readonly consent: ConsentService) {
    if (this.consent.choice() === 'granted') this.loadGtag();
  }

  /** Call right after ConsentService.grant() — the constructor's one-time check only covers
   *  consent that was already granted on a previous visit. */
  onConsentGranted(): void {
    this.loadGtag();
  }

  trackEvent(name: AnalyticsEvent, params?: Record<string, string | number>): void {
    if (this.consent.choice() !== 'granted' || !window.gtag) return;
    window.gtag('event', name, params);
  }

  private loadGtag(): void {
    if (this.loaded) return;
    this.loaded = true;

    window.dataLayer = window.dataLayer || [];
    window.gtag =
      window.gtag ||
      function gtag(...args: unknown[]) {
        window.dataLayer!.push(args);
      };

    // Consent Mode v2 signals, sent even though analytics_storage is immediately granted
    // here — ad_* stay denied since nothing in this app uses Google Ads/Signals, and this is
    // the one place that'd need to change if that ever did.
    window.gtag('consent', 'default', {
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
      analytics_storage: 'denied'
    });
    window.gtag('consent', 'update', { analytics_storage: 'granted' });
    window.gtag('js', new Date());
    window.gtag('config', GA_MEASUREMENT_ID, { anonymize_ip: true });

    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
    document.head.appendChild(script);
  }
}
