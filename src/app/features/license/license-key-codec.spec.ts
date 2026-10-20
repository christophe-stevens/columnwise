import { describe, expect, it } from 'vitest';
import { decodeLicenseKey } from './license-key-codec';

// Signed by tools/sign-license.mjs against a real (throwaway, test-only) keypair. Signature
// correctness itself is verified in license-verify.service.spec.ts — this file only checks
// structural decoding.
const VALID_KEY =
  'CW1.eyJraWQiOiJ0ZXN0Zml4MDEiLCJ0aWVyIjoiYW5udWFsIiwiaWF0IjoiMjAyNC0wMS0wMVQwMDowMDowMC4wMDBaIiwiZXhwIjoiMjAzMy0xMi0yOVQwMDowMDowMC4wMDBaIn0.YtdJQ3V6Novt5jVgtAPlTf3LLxg3aAnQb4HSv5nCRB8Q_qao8swiETgtQi91HT4Q6tuxTK96uhZz5kCF7yTvsw';

describe('decodeLicenseKey', () => {
  it('decodes a well-formed key into its payload', () => {
    const result = decodeLicenseKey(VALID_KEY);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload).toEqual({
      kid: 'testfix01',
      tier: 'annual',
      iat: '2024-01-01T00:00:00.000Z',
      exp: '2033-12-29T00:00:00.000Z'
    });
  });

  it('tolerates surrounding whitespace (common when pasting)', () => {
    const result = decodeLicenseKey(`  ${VALID_KEY}\n`);
    expect(result.ok).toBe(true);
  });

  it('rejects an unknown format tag', () => {
    const result = decodeLicenseKey(VALID_KEY.replace('CW1.', 'CW2.'));
    expect(result.ok).toBe(false);
  });

  it('rejects a key with the wrong number of segments', () => {
    expect(decodeLicenseKey('CW1.onlyonepart').ok).toBe(false);
    expect(decodeLicenseKey('CW1.a.b.c').ok).toBe(false);
  });

  it('rejects invalid base64', () => {
    expect(decodeLicenseKey('CW1.not!!valid!!base64.alsoNotValid!!').ok).toBe(false);
  });

  it('rejects a payload that is valid base64 but not valid JSON', () => {
    const notJson = btoa('this is not json').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(decodeLicenseKey(`CW1.${notJson}.abc`).ok).toBe(false);
  });

  it('rejects a payload missing required fields', () => {
    const incomplete = { kid: 'x' }; // missing tier/iat/exp
    const encoded = btoa(JSON.stringify(incomplete)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(decodeLicenseKey(`CW1.${encoded}.abc`).ok).toBe(false);
  });

  it('rejects an invalid tier value', () => {
    const bad = { kid: 'x', tier: 'lifetime', iat: '2024-01-01T00:00:00Z', exp: '2025-01-01T00:00:00Z' };
    const encoded = btoa(JSON.stringify(bad)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(decodeLicenseKey(`CW1.${encoded}.abc`).ok).toBe(false);
  });

  it('rejects unparseable date fields', () => {
    const bad = { kid: 'x', tier: 'annual', iat: 'not-a-date', exp: '2025-01-01T00:00:00Z' };
    const encoded = btoa(JSON.stringify(bad)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(decodeLicenseKey(`CW1.${encoded}.abc`).ok).toBe(false);
  });
});
