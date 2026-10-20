import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LicenseTimeService } from './license-time.service';

const CACHE_KEY = 'columnwise.license.lastKnownGoodUtc';

function mockFetchOnce(impl: () => Promise<Partial<Response>>) {
  vi.stubGlobal('fetch', vi.fn(impl));
}

describe('LicenseTimeService', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  describe('fetchOnlineUtcMillis', () => {
    it('parses a timeapi.io-shaped response into epoch millis', async () => {
      mockFetchOnce(async () => ({
        ok: true,
        json: async () => ({ dateTime: '2026-07-29T14:40:17.7084743', timeZone: 'UTC' })
      }));
      const svc = new LicenseTimeService();
      const millis = await svc.fetchOnlineUtcMillis();
      expect(millis).toBe(Date.parse('2026-07-29T14:40:17Z'));
    });

    it('returns null on a non-ok response', async () => {
      mockFetchOnce(async () => ({ ok: false }));
      const svc = new LicenseTimeService();
      expect(await svc.fetchOnlineUtcMillis()).toBeNull();
    });

    it('returns null when fetch rejects, never throws', async () => {
      mockFetchOnce(async () => {
        throw new Error('network down');
      });
      const svc = new LicenseTimeService();
      await expect(svc.fetchOnlineUtcMillis()).resolves.toBeNull();
    });

    it('returns null for an unparseable dateTime field', async () => {
      mockFetchOnce(async () => ({ ok: true, json: async () => ({ dateTime: 'not-a-date' }) }));
      const svc = new LicenseTimeService();
      expect(await svc.fetchOnlineUtcMillis()).toBeNull();
    });
  });

  describe('getTrustedNowMillis', () => {
    it('advances and persists the cache on a successful fetch', async () => {
      mockFetchOnce(async () => ({
        ok: true,
        json: async () => ({ dateTime: '2026-07-29T00:00:00' })
      }));
      const svc = new LicenseTimeService();
      const result = await svc.getTrustedNowMillis();
      expect(result).toBe(Date.parse('2026-07-29T00:00:00Z'));
      expect(JSON.parse(localStorage.getItem(CACHE_KEY)!).epochMs).toBe(result);
    });

    it('falls back to the cached floor (not Date.now()) when the fetch fails', async () => {
      const cachedMillis = Date.parse('2026-06-01T00:00:00Z');
      localStorage.setItem(CACHE_KEY, JSON.stringify({ epochMs: cachedMillis }));
      mockFetchOnce(async () => {
        throw new Error('offline');
      });
      const svc = new LicenseTimeService();
      const result = await svc.getTrustedNowMillis();
      expect(result).toBe(cachedMillis);
    });

    it('does not overwrite the cache when the fetch fails', async () => {
      const cachedMillis = Date.parse('2026-06-01T00:00:00Z');
      localStorage.setItem(CACHE_KEY, JSON.stringify({ epochMs: cachedMillis }));
      mockFetchOnce(async () => ({ ok: false }));
      const svc = new LicenseTimeService();
      await svc.getTrustedNowMillis();
      expect(JSON.parse(localStorage.getItem(CACHE_KEY)!).epochMs).toBe(cachedMillis);
    });

    it('falls back to Date.now() only when there is no cache and the fetch fails (bootstrap gap)', async () => {
      mockFetchOnce(async () => {
        throw new Error('offline');
      });
      const svc = new LicenseTimeService();
      const before = Date.now();
      const result = await svc.getTrustedNowMillis();
      const after = Date.now();
      expect(result).toBeGreaterThanOrEqual(before);
      expect(result).toBeLessThanOrEqual(after);
    });
  });
});
