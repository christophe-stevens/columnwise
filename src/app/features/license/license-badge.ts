import { Component, inject, signal } from '@angular/core';
import { LicenseService, isLicenseUsable } from './license.service';
import { AnalyticsService } from '../../core/analytics.service';

const STATUS_LABELS: Record<string, string> = {
  checking: 'Checking…',
  invalid: 'License key not recognised',
  unavailable: 'Cannot verify a license in this browser context',
  expired: 'License expired, renew to reproduce imported pipelines'
};

@Component({
  selector: 'app-license-badge',
  templateUrl: './license-badge.html',
  styleUrl: './license-badge.css'
})
export class LicenseBadge {
  protected readonly license = inject(LicenseService);
  private readonly analytics = inject(AnalyticsService);
  protected readonly expanded = signal(false);
  protected readonly draftKey = signal('');
  protected readonly busy = signal(false);
  protected readonly statusLabels = STATUS_LABELS;

  protected toggle(): void {
    this.expanded.update((v) => !v);
  }

  protected async applyKey(): Promise<void> {
    const raw = this.draftKey().trim();
    if (!raw) return;
    this.busy.set(true);
    this.license.setKey(raw);
    const verdict = await this.license.checkNow();
    this.busy.set(false);
    this.draftKey.set('');
    if (isLicenseUsable(verdict)) this.analytics.trackEvent('license_key_activated');
  }

  protected trackPurchaseClick(tier: 'trial' | 'annual'): void {
    this.analytics.trackEvent('license_purchase_clicked', { tier });
    // GA4 ecommerce event, imported into Google Ads as a "Begin checkout" conversion — the
    // signal that an ad visitor got as far as wanting to pay, distinct from an actual Gumroad
    // sale (which this app has no visibility into).
    this.analytics.trackEvent('begin_checkout', {
      currency: 'GBP',
      value: tier === 'trial' ? 7 : 39,
      plan: tier
    });
  }

  protected clear(): void {
    this.license.clearKey();
    this.expanded.set(true);
  }

  protected daysUntilExpiry(): number | null {
    const exp = this.license.expiryDate();
    if (!exp) return null;
    return Math.ceil((exp.getTime() - Date.now()) / (24 * 60 * 60 * 1000));
  }

  protected formattedExpiry(): string {
    const exp = this.license.expiryDate();
    return exp ? exp.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '';
  }
}
