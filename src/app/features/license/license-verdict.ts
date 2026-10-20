export type LicenseVerdict = 'valid' | 'expiring-soon' | 'expired';

export const EXPIRING_SOON_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

/** Pure — no clock reads. Caller decides what "now" means (online fetch vs. cached floor). */
export function computeLicenseVerdict(expIso: string, nowUtcMillis: number): LicenseVerdict {
  const expMillis = Date.parse(expIso);
  if (nowUtcMillis >= expMillis) return 'expired';
  if (expMillis - nowUtcMillis <= EXPIRING_SOON_WINDOW_MS) return 'expiring-soon';
  return 'valid';
}

/**
 * The anti-rollback core: the cached "last known good" UTC time may only move forward.
 * A failed online fetch must never regress it, and a successful one only advances it if
 * the fetched time is actually later than what's cached (guards against a fetch that
 * itself returns a bogus, earlier timestamp).
 */
export function updateLastKnownGood(cachedMs: number | null, fetchedMs: number): number {
  return Math.max(cachedMs ?? 0, fetchedMs);
}
