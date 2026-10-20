import { Injectable } from '@angular/core';
import { LICENSE_PUBLIC_KEY_SPKI_B64 } from './license-public-key';

export type VerifySignatureResult = 'valid-signature' | 'invalid-signature' | 'unavailable';

/**
 * Verifies a license key's ECDSA P-256 signature via the browser's native Web Crypto API —
 * same "no new dependency for crypto" posture as hash.service.ts. Unlike hash.service.ts,
 * unavailability here is NOT something callers should fail open on: if we can't check a
 * signature at all, we can't distinguish a real key from a forged one (see LicenseService).
 *
 * Web Crypto's ECDSA verify() expects the raw IEEE P1363 r‖s signature (64 bytes for P-256),
 * not DER — tools/sign-license.mjs signs with dsaEncoding:'ieee-p1363' specifically so the
 * two sides agree on format.
 */
@Injectable({ providedIn: 'root' })
export class LicenseVerifyService {
  isAvailable(): boolean {
    return typeof crypto !== 'undefined' && typeof crypto.subtle?.importKey === 'function';
  }

  async verify(payloadBytes: Uint8Array<ArrayBuffer>, signatureBytes: Uint8Array<ArrayBuffer>): Promise<VerifySignatureResult> {
    if (!this.isAvailable()) return 'unavailable';

    try {
      const publicKey = await crypto.subtle.importKey(
        'spki',
        base64ToBytes(LICENSE_PUBLIC_KEY_SPKI_B64),
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['verify']
      );
      const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey, signatureBytes, payloadBytes);
      return ok ? 'valid-signature' : 'invalid-signature';
    } catch {
      return 'invalid-signature';
    }
  }
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
