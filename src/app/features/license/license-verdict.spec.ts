import { describe, expect, it } from 'vitest';
import { computeLicenseVerdict, EXPIRING_SOON_WINDOW_MS, updateLastKnownGood } from './license-verdict';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('computeLicenseVerdict', () => {
  const exp = '2027-01-01T00:00:00.000Z';
  const expMillis = Date.parse(exp);

  it('is valid well before expiry', () => {
    expect(computeLicenseVerdict(exp, expMillis - 30 * DAY_MS)).toBe('valid');
  });

  it('is expiring-soon exactly at the 14-day boundary', () => {
    expect(computeLicenseVerdict(exp, expMillis - EXPIRING_SOON_WINDOW_MS)).toBe('expiring-soon');
  });

  it('is valid one millisecond before the 14-day boundary', () => {
    expect(computeLicenseVerdict(exp, expMillis - EXPIRING_SOON_WINDOW_MS - 1)).toBe('valid');
  });

  it('is expiring-soon partway through the window', () => {
    expect(computeLicenseVerdict(exp, expMillis - 5 * DAY_MS)).toBe('expiring-soon');
  });

  it('is expired exactly at the expiry instant', () => {
    expect(computeLicenseVerdict(exp, expMillis)).toBe('expired');
  });

  it('is expired after expiry', () => {
    expect(computeLicenseVerdict(exp, expMillis + DAY_MS)).toBe('expired');
  });
});

describe('updateLastKnownGood', () => {
  it('adopts the fetched time when there is no cached floor yet', () => {
    expect(updateLastKnownGood(null, 1000)).toBe(1000);
  });

  it('advances the cache when the fetched time is later', () => {
    expect(updateLastKnownGood(1000, 2000)).toBe(2000);
  });

  it('never regresses the cache when the fetched time is earlier (the anti-rollback guarantee)', () => {
    expect(updateLastKnownGood(2000, 1000)).toBe(2000);
  });

  it('is a no-op when fetched equals cached', () => {
    expect(updateLastKnownGood(1500, 1500)).toBe(1500);
  });
});
