import { Injectable } from '@angular/core';

/**
 * SHA-256 tamper-evidence hashing for exported pipeline specs, via the browser's native
 * Web Crypto API — no dependency needed. crypto.subtle requires a secure context (HTTPS or
 * localhost) and is absent under file://, which this "never uploaded, runs entirely in your
 * browser" tool plausibly invites (fully offline use). Callers must treat a null result as
 * "integrity hash unavailable," not an error.
 */
@Injectable({ providedIn: 'root' })
export class HashService {
  isAvailable(): boolean {
    return typeof crypto !== 'undefined' && typeof crypto.subtle?.digest === 'function';
  }

  async sha256Hex(text: string): Promise<string | null> {
    if (!this.isAvailable()) return null;
    const data = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
}
