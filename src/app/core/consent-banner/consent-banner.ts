import { Component, inject } from '@angular/core';
import { ConsentService } from '../consent.service';
import { AnalyticsService } from '../analytics.service';

@Component({
  selector: 'app-consent-banner',
  templateUrl: './consent-banner.html',
  styleUrl: './consent-banner.css'
})
export class ConsentBanner {
  protected readonly consent = inject(ConsentService);
  private readonly analytics = inject(AnalyticsService);

  protected accept(): void {
    this.consent.grant();
    this.analytics.onConsentGranted();
  }
}
