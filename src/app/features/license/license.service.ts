import { Injectable, computed, signal } from '@angular/core';
import { LicenseVerifyService } from './license-verify.service';
import { LicenseTimeService } from './license-time.service';
import { decodeLicenseKey, LicensePayload } from './license-key-codec';
import { computeLicenseVerdict } from './license-verdict';

export type LicenseStatus = 'none' | 'checking' | 'valid' | 'expiring-soon' | 'expired' | 'invalid' | 'unavailable';

const STORAGE_KEY = 'columnwise.license.key';

/** Statuses under which the gated re-run action is allowed to proceed. */
const USABLE_STATUSES = new Set<LicenseStatus>(['valid', 'expiring-soon']);

export function isLicenseUsable(status: LicenseStatus): boolean {
  return USABLE_STATUSES.has(status);
}

/** Free version caps a pipeline at this many steps; a usable license lifts the cap. */
export const FREE_PIPELINE_STEP_LIMIT = 3;

/**
 * This is a UI-level convenience gate on one feature (re-running an imported/saved
 * pipeline spec), not a security boundary — no obfuscation or anti-tamper logic is applied
 * here, by design. A determined technical user could bypass it; that's an accepted
 * trade-off, not an oversight (see plan notes).
 */
@Injectable({ providedIn: 'root' })
export class LicenseService {
  constructor(
    private readonly verifyService: LicenseVerifyService,
    private readonly timeService: LicenseTimeService
  ) {
    const stored = this.readStoredKey();
    if (stored) {
      this.keyString.set(stored);
      void this.checkNow();
    }
  }

  readonly keyString = signal<string | null>(null);
  readonly status = signal<LicenseStatus>('none');
  readonly payload = signal<LicensePayload | null>(null);

  readonly expiryDate = computed<Date | null>(() => {
    const p = this.payload();
    return p ? new Date(p.exp) : null;
  });

  setKey(raw: string): void {
    this.keyString.set(raw);
    this.writeStoredKey(raw);
    this.status.set('checking');
    this.payload.set(null);
  }

  clearKey(): void {
    this.keyString.set(null);
    this.payload.set(null);
    this.status.set('none');
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }

  /** The actual enforcement call: verifies the signature, then checks expiry against trusted time. */
  async checkNow(): Promise<LicenseStatus> {
    const raw = this.keyString();
    if (!raw) {
      this.status.set('none');
      return 'none';
    }

    this.status.set('checking');

    const decoded = decodeLicenseKey(raw);
    if (!decoded.ok) {
      this.payload.set(null);
      this.status.set('invalid');
      return 'invalid';
    }

    if (!this.verifyService.isAvailable()) {
      // Blocking, not fail-open: if we can't verify a signature at all, we can't tell a
      // real key from a forged one — the one deliberate divergence from hash.service.ts's
      // graceful-degrade posture, since failing open here would defeat the gate entirely.
      this.status.set('unavailable');
      return 'unavailable';
    }

    const verifyResult = await this.verifyService.verify(decoded.payloadBytes, decoded.signatureBytes);
    if (verifyResult !== 'valid-signature') {
      this.payload.set(null);
      this.status.set('invalid');
      return 'invalid';
    }

    this.payload.set(decoded.payload);
    const nowMillis = await this.timeService.getTrustedNowMillis();
    const verdict = computeLicenseVerdict(decoded.payload.exp, nowMillis);
    this.status.set(verdict);
    return verdict;
  }

  private readStoredKey(): string | null {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  }

  private writeStoredKey(raw: string): void {
    try {
      localStorage.setItem(STORAGE_KEY, raw);
    } catch {
      // Private browsing / storage quota — key still works for this session via keyString().
    }
  }
}
