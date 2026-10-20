import { Injectable } from '@angular/core';
import { updateLastKnownGood } from './license-verdict';

// Swappable behind this one function if it proves unreliable — worldtimeapi.org (the more
// commonly cited option) failed to connect during evaluation; timeapi.io responded cleanly.
const TIME_API_URL = 'https://timeapi.io/api/time/current/zone?timeZone=UTC';
const FETCH_TIMEOUT_MS = 4000;
const CACHE_KEY = 'columnwise.license.lastKnownGoodUtc';

/**
 * Expiry must be checked against online UTC, not the device clock (which a user could roll
 * back to defeat expiry). If the online fetch fails, this falls back to a cached
 * "last known good" UTC time that can only ever move forward (see updateLastKnownGood) —
 * so a rolled-back clock plus no network still can't resurrect an expired key.
 *
 * One accepted, narrow gap: a brand-new install with no cache yet and no network has
 * nothing better than Date.now() for that single first check. Low value to exploit (delays
 * paywall re-entry once) — consistent with "honest deterrent, not DRM," not worth solving.
 */
@Injectable({ providedIn: 'root' })
export class LicenseTimeService {
  async fetchOnlineUtcMillis(): Promise<number | null> {
    // Skip the round-trip (and its timeout) entirely when the browser already knows it's
    // offline — otherwise every license check while offline (e.g. re-running a saved
    // pipeline) stalls for the full FETCH_TIMEOUT_MS before falling back to the cache below,
    // which is exactly the kind of friction the offline story can't afford.
    if (!navigator.onLine) return null;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(TIME_API_URL, { signal: controller.signal });
      if (!res.ok) return null;
      const data = await res.json();
      return parseTimeApiDateTime(typeof data?.dateTime === 'string' ? data.dateTime : '');
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }

  getCachedLastKnownGoodMillis(): number | null {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return typeof parsed?.epochMs === 'number' ? parsed.epochMs : null;
    } catch {
      return null;
    }
  }

  private setCachedLastKnownGoodMillis(ms: number): void {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ epochMs: ms }));
    } catch {
      // Private browsing / storage quota — degrades to in-memory-only for this session.
    }
  }

  /** The single call sites should use: best available trusted "now" for an expiry check. */
  async getTrustedNowMillis(): Promise<number> {
    const cached = this.getCachedLastKnownGoodMillis();
    const fetched = await this.fetchOnlineUtcMillis();
    if (fetched !== null) {
      const updated = updateLastKnownGood(cached, fetched);
      this.setCachedLastKnownGoodMillis(updated);
      return updated;
    }
    return cached ?? Date.now();
  }
}

/** e.g. "2026-07-29T14:40:17.7084743" — naive datetime, already UTC since we request that zone. */
function parseTimeApiDateTime(dateTime: string): number | null {
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(\.\d+)?$/.exec(dateTime);
  if (!match) return null;
  const millis = Date.parse(match[1] + 'Z');
  return Number.isNaN(millis) ? null : millis;
}
