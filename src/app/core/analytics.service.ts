import { Injectable, Optional } from '@angular/core';
import { EntryContextService } from './entry-context.service';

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

/** Events that always carry where the visit came from. */
const CONTEXT_EVENTS: ReadonlySet<AnalyticsEvent> = new Set<AnalyticsEvent>(['file_loaded', 'tour_started', 'begin_checkout']);

/** The only parameter keys that can ever be sent. */
const ALLOWED_PARAMS: ReadonlySet<string> = new Set([
  'task', 'entry_page', 'format', 'action', 'steps', 'step', 'rows', 'to', 'included', 'what', 'tier',
  'currency', 'value', 'plan'
]);
/** Text parameters must look like an enum value or a page path ("csv", "remove-duplicates",
 *  "/open-spss/"), never like free text: no spaces, no capitals, short. A file name, column
 *  name or cell value that somehow reached here is dropped, not sent. */
const SAFE_TEXT = /^[a-z0-9_./-]{1,40}$/;

export function sanitizeParams(params: Record<string, string | number> | undefined): Record<string, string | number> | undefined {
  if (!params) return undefined;
  const out: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(params)) {
    if (!ALLOWED_PARAMS.has(key)) continue;
    if (typeof value === 'number' ? Number.isFinite(value) : key === 'currency' ? value === 'GBP' : SAFE_TEXT.test(value)) out[key] = value;
  }
  return Object.keys(out).length ? out : undefined;
}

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
 * A unit test can just `new AnalyticsService()` (no entry context: task 'none', entry page
 * 'direct').
 */
@Injectable({ providedIn: 'root' })
export class AnalyticsService {
  constructor(@Optional() private readonly entry: EntryContextService | null = null) {}

  trackEvent(name: AnalyticsEvent, params?: Record<string, string | number>): void {
    if (typeof window.gtag !== 'function') return; // tag blocked (ad blocker) or offline
    const withContext = CONTEXT_EVENTS.has(name)
      ? { task: this.entry?.params.task ?? 'none', entry_page: this.entry?.params.entryPage ?? 'direct', ...params }
      : params;
    window.gtag('event', name, sanitizeParams(withContext));
  }
}
