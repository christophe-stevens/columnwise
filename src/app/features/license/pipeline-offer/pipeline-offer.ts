import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { OfferService } from '../offer.service';
import { PipelineStore } from '../../../data/store/pipeline-store';
import { AnalyticsService } from '../../../core/analytics.service';
import { LicenseService, isLicenseUsable } from '../license.service';
import { CHECKOUT_URLS, CheckoutTier, trackBeginCheckout } from '../checkout';

/**
 * The licence offer, framed around what the user built: "Save this 4-step pipeline and rerun
 * it any time". A native <dialog> (showModal) gives focus trapping and Esc-to-close for free.
 * Closing it never changes the pipeline or the data.
 */
@Component({
  selector: 'app-pipeline-offer',
  templateUrl: './pipeline-offer.html',
  styleUrl: './pipeline-offer.css'
})
export class PipelineOffer {
  protected readonly offer = inject(OfferService);
  private readonly store = inject(PipelineStore);
  private readonly analytics = inject(AnalyticsService);
  private readonly license = inject(LicenseService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly urls = CHECKOUT_URLS;
  protected readonly draftKey = signal('');
  protected readonly keyMessage = signal<string | null>(null);
  protected readonly busy = signal(false);

  protected readonly heading = computed(() => {
    const n = this.store.steps().length;
    const what = n ? `this ${n}-step pipeline` : 'your pipeline';
    return `Save ${what} and rerun it any time`;
  });

  protected readonly reasonText = computed(() => {
    switch (this.offer.reason()) {
      case 'limit':
        return 'Free pipelines have up to 3 steps. A licence removes the limit and lets you save, download and rerun your pipeline on next month’s file in one click.';
      case 'download':
        return 'Download the pipeline as a file to keep, share with a colleague, or rerun later.';
      case 'load':
        return 'Load a saved or downloaded pipeline and rerun it on a new file in one click.';
      default:
        return 'Keep it in this browser and rerun it on next month’s file in one click.';
    }
  });

  constructor() {
    effect(() => {
      const el = this.dialog().nativeElement;
      if (this.offer.reason() && !el.open) el.showModal();
      if (!this.offer.reason() && el.open) el.close();
    });
  }

  protected checkout(tier: CheckoutTier): void {
    trackBeginCheckout(this.analytics, tier);
  }

  protected async applyKey(): Promise<void> {
    const raw = this.draftKey().trim();
    if (!raw) return;
    this.busy.set(true);
    this.license.setKey(raw);
    const verdict = await this.license.checkNow();
    this.busy.set(false);
    if (isLicenseUsable(verdict)) {
      this.analytics.trackEvent('license_key_activated');
      this.draftKey.set('');
      this.keyMessage.set(null);
      this.offer.close();
    } else {
      this.keyMessage.set('That key wasn’t recognised, or it has expired.');
    }
  }

  /** Esc and the close button both land here via the dialog's close event. */
  protected onClosed(): void {
    this.offer.close();
  }
}
