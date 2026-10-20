import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LicenseService, isLicenseUsable } from './license.service';
import { LicenseVerifyService } from './license-verify.service';
import { LicenseTimeService } from './license-time.service';

// Same fixtures as license-verify.service.spec.ts / license-key-codec.spec.ts.
const VALID_KEY = // annual, expires 2033-12-29
  'CW1.eyJraWQiOiJ0ZXN0Zml4MDEiLCJ0aWVyIjoiYW5udWFsIiwiaWF0IjoiMjAyNC0wMS0wMVQwMDowMDowMC4wMDBaIiwiZXhwIjoiMjAzMy0xMi0yOVQwMDowMDowMC4wMDBaIn0.YtdJQ3V6Novt5jVgtAPlTf3LLxg3aAnQb4HSv5nCRB8Q_qao8swiETgtQi91HT4Q6tuxTK96uhZz5kCF7yTvsw';
const EXPIRED_KEY = // trial, expired 2020-01-08
  'CW1.eyJraWQiOiJ0ZXN0Zml4MDIiLCJ0aWVyIjoidHJpYWwiLCJpYXQiOiIyMDIwLTAxLTAxVDAwOjAwOjAwLjAwMFoiLCJleHAiOiIyMDIwLTAxLTA4VDAwOjAwOjAwLjAwMFoifQ.5TrqoKDLv6BeSqsn835u_56xCwPtC2XvsuRdpiRSUkVypv3sb5ViWglfZsGx8RcIn3-Cs2WTIv-ZR5Nr9Jrynw';

function mockTimeFetch(iso: string) {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ dateTime: iso }) })));
}

function makeService(): LicenseService {
  return new LicenseService(new LicenseVerifyService(), new LicenseTimeService());
}

describe('LicenseService', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('starts with status "none" when no key is stored', () => {
    expect(makeService().status()).toBe('none');
  });

  it('rejects a garbage key as invalid', async () => {
    mockTimeFetch('2026-01-01T00:00:00');
    const svc = makeService();
    svc.setKey('not-a-real-key');
    expect(await svc.checkNow()).toBe('invalid');
  });

  it('accepts a genuinely signed, unexpired key as valid', async () => {
    mockTimeFetch('2026-01-01T00:00:00');
    const svc = makeService();
    svc.setKey(VALID_KEY);
    expect(await svc.checkNow()).toBe('valid');
    expect(svc.payload()?.tier).toBe('annual');
    expect(svc.expiryDate()?.toISOString()).toBe('2033-12-29T00:00:00.000Z');
  });

  it('flags a genuinely signed but expired key as expired', async () => {
    mockTimeFetch('2026-01-01T00:00:00');
    const svc = makeService();
    svc.setKey(EXPIRED_KEY);
    expect(await svc.checkNow()).toBe('expired');
  });

  it('persists the key to localStorage on setKey and reloads it on the next construction', () => {
    const svc1 = makeService();
    svc1.setKey(VALID_KEY);
    expect(localStorage.getItem('columnwise.license.key')).toBe(VALID_KEY);

    const svc2 = makeService();
    expect(svc2.keyString()).toBe(VALID_KEY);
  });

  it('clearKey removes the stored key and resets to "none"', async () => {
    mockTimeFetch('2026-01-01T00:00:00');
    const svc = makeService();
    svc.setKey(VALID_KEY);
    await svc.checkNow();

    svc.clearKey();
    expect(svc.keyString()).toBeNull();
    expect(svc.payload()).toBeNull();
    expect(svc.status()).toBe('none');
    expect(localStorage.getItem('columnwise.license.key')).toBeNull();
  });
});

describe('isLicenseUsable', () => {
  it('treats valid and expiring-soon as usable', () => {
    expect(isLicenseUsable('valid')).toBe(true);
    expect(isLicenseUsable('expiring-soon')).toBe(true);
  });

  it('treats every other status as not usable', () => {
    for (const status of ['none', 'checking', 'expired', 'invalid', 'unavailable'] as const) {
      expect(isLicenseUsable(status)).toBe(false);
    }
  });
});
