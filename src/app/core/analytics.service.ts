import { Injectable } from '@angular/core';

/**
 * Fixed allowlist of event names. The point of a union type here, not just documentation,
 * is that trackEvent() cannot be called with an arbitrary string. A file name, column name
 * or value can never flow through this API, even by accident; only these generic signals can.
 */
export type AnalyticsEvent =
  | 'workspace_opened'
  | 'recipe_downloaded'
  | 'recipe_saved'
  | 'license_purchase_clicked'
  | 'license_key_activated'
  | 'pwa_installed'
  | 'begin_checkout'
  // First-use funnel.
  | 'file_loaded'
  | 'example_data_used'
  | 'action_applied'
  | 'steps_3_reached'
  | 'recipe_saved_attempt'
  | 'export_done'
  | 'tour_started'
  | 'tour_step_completed'
  | 'tour_skipped'
  | 'tour_completed'
  | 'autotype_enabled'
  | 'autotype_disabled'
  | 'quarantine_shown'
  | 'quarantine_reviewed'
  | 'column_type_changed'
  | 'export_with_setaside_rows';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

/**
 * Sends funnel events to GA4. The Google tag is loaded by the inline Consent Mode v2 snippet
 * in src/index.html (every consent type 'denied' until the visitor accepts; ConsentService
 * sends the update), so this service never loads anything itself and never decides consent:
 * before Accept, Google receives the event as a cookieless, anonymous ping; after, as normal.
 *
 * Deliberately a plain constructor-injected service with no dependencies, so a unit test is
 * just `new AnalyticsService()`.
 */
@Injectable({ providedIn: 'root' })
export class AnalyticsService {
  trackEvent(name: AnalyticsEvent, params?: Record<string, string | number>): void {
    if (typeof window.gtag !== 'function') return; // tag blocked (ad blocker) or offline
    window.gtag('event', name, params);
  }
}
