export interface LicensePayload {
  kid: string;
  tier: 'trial' | 'annual';
  /** ISO-8601 UTC */
  iat: string;
  /** ISO-8601 UTC */
  exp: string;
}

export type DecodedLicenseKey =
  | { ok: true; payloadBytes: Uint8Array<ArrayBuffer>; signatureBytes: Uint8Array<ArrayBuffer>; payload: LicensePayload }
  | { ok: false; error: string };

const FORMAT_TAG = 'CW1';

/**
 * Parses a "CW1.<payload>.<signature>" license key string. Decoding alone proves nothing —
 * it only extracts the bytes; LicenseVerifyService checks the signature actually matches.
 * There is no encode counterpart here on purpose: only the offline tools/sign-license.mjs
 * script ever produces a key.
 */
export function decodeLicenseKey(raw: string): DecodedLicenseKey {
  const trimmed = raw.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 3 || parts[0] !== FORMAT_TAG) {
    return { ok: false, error: "That doesn't look like a Columnwise license key." };
  }

  let payloadBytes: Uint8Array<ArrayBuffer>;
  let signatureBytes: Uint8Array<ArrayBuffer>;
  try {
    payloadBytes = base64UrlDecode(parts[1]);
    signatureBytes = base64UrlDecode(parts[2]);
  } catch {
    return { ok: false, error: 'License key is not valid base64.' };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(new TextDecoder().decode(payloadBytes));
  } catch {
    return { ok: false, error: 'License key payload is not valid JSON.' };
  }

  if (!isValidPayloadShape(parsedJson)) {
    return { ok: false, error: 'License key payload is missing required fields.' };
  }

  return { ok: true, payloadBytes, signatureBytes, payload: parsedJson };
}

function isValidPayloadShape(v: unknown): v is LicensePayload {
  if (!v || typeof v !== 'object') return false;
  const p = v as Record<string, unknown>;
  return (
    typeof p['kid'] === 'string' &&
    p['kid'].length > 0 &&
    (p['tier'] === 'trial' || p['tier'] === 'annual') &&
    typeof p['iat'] === 'string' &&
    !Number.isNaN(Date.parse(p['iat'])) &&
    typeof p['exp'] === 'string' &&
    !Number.isNaN(Date.parse(p['exp']))
  );
}

function base64UrlDecode(s: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Error('Invalid base64url');
  const standard = s.replace(/-/g, '+').replace(/_/g, '/');
  const padded = standard + '='.repeat((4 - (standard.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
