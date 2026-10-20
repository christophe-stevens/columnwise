// Shared core used by both sign-license.mjs (manual CLI) and gumroad-webhook-server.mjs
// (automatic, per-sale). Kept dependency-free — just node:crypto.

import { sign, createPrivateKey, randomBytes } from 'node:crypto';

/**
 * @param {{ tier: 'trial' | 'annual', days: number, privateKeyPem: string, kid?: string, now?: Date }} opts
 * @returns {{ key: string, payload: { kid: string, tier: string, iat: string, exp: string } }}
 */
export function mintLicenseKey({ tier, days, privateKeyPem, kid, now }) {
  const privateKey = createPrivateKey(privateKeyPem);
  const issuedAt = now ?? new Date();
  const exp = new Date(issuedAt.getTime() + days * 24 * 60 * 60 * 1000);

  const payload = {
    kid: kid ?? randomBytes(4).toString('hex'),
    tier,
    iat: issuedAt.toISOString(),
    exp: exp.toISOString()
  };

  const payloadBytes = Buffer.from(JSON.stringify(payload), 'utf8');

  // dsaEncoding: 'ieee-p1363' is mandatory — Node's default is DER, which the browser's
  // Web Crypto crypto.subtle.verify() (used client-side) cannot read.
  const signature = sign('sha256', payloadBytes, { key: privateKey, dsaEncoding: 'ieee-p1363' });

  const key = `CW1.${payloadBytes.toString('base64url')}.${signature.toString('base64url')}`;
  return { key, payload };
}
