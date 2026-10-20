import { describe, expect, it } from 'vitest';
import { LicenseVerifyService } from './license-verify.service';
import { decodeLicenseKey } from './license-key-codec';

// All three signed by tools/sign-license.mjs. VALID_KEY and WRONG_KEYPAIR_KEY share the
// exact same payload — WRONG_KEYPAIR_KEY was signed with a different (throwaway, discarded)
// private key, so its signature must fail against the real public key embedded in the app.
const VALID_KEY =
  'CW1.eyJraWQiOiJ0ZXN0Zml4MDEiLCJ0aWVyIjoiYW5udWFsIiwiaWF0IjoiMjAyNC0wMS0wMVQwMDowMDowMC4wMDBaIiwiZXhwIjoiMjAzMy0xMi0yOVQwMDowMDowMC4wMDBaIn0.YtdJQ3V6Novt5jVgtAPlTf3LLxg3aAnQb4HSv5nCRB8Q_qao8swiETgtQi91HT4Q6tuxTK96uhZz5kCF7yTvsw';
const WRONG_KEYPAIR_KEY =
  'CW1.eyJraWQiOiJ0ZXN0Zml4MDEiLCJ0aWVyIjoiYW5udWFsIiwiaWF0IjoiMjAyNC0wMS0wMVQwMDowMDowMC4wMDBaIiwiZXhwIjoiMjAzMy0xMi0yOVQwMDowMDowMC4wMDBaIn0.3r-HfYt4eFuR3SzT4oYerirWE-cr5zNNdnaWFupXc29PQJNWgB-H1JJvigDvn5_7nSxMwvn8pX3v7KD7xMgIGQ';

describe('LicenseVerifyService', () => {
  const svc = new LicenseVerifyService();

  it('reports Web Crypto as available in this environment', () => {
    expect(svc.isAvailable()).toBe(true);
  });

  it('verifies a genuinely signed key as valid', async () => {
    const decoded = decodeLicenseKey(VALID_KEY);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;

    const result = await svc.verify(decoded.payloadBytes, decoded.signatureBytes);
    expect(result).toBe('valid-signature');
  });

  it('rejects a signature produced by a different keypair over the same payload', async () => {
    const decoded = decodeLicenseKey(WRONG_KEYPAIR_KEY);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;

    const result = await svc.verify(decoded.payloadBytes, decoded.signatureBytes);
    expect(result).toBe('invalid-signature');
  });

  it('rejects a tampered payload even with a genuinely-issued signature', async () => {
    const decoded = decodeLicenseKey(VALID_KEY);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;

    const tamperedPayload = new Uint8Array(decoded.payloadBytes);
    // Flip one byte — e.g. change a character inside the JSON payload text.
    tamperedPayload[10] = tamperedPayload[10] ^ 0xff;

    const result = await svc.verify(tamperedPayload, decoded.signatureBytes);
    expect(result).toBe('invalid-signature');
  });
});
