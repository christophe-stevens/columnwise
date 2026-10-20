import { Injectable, signal } from '@angular/core';
import { AnalyticsService } from './analytics.service';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * Backs the "Install Columnwise" button. `beforeinstallprompt` is Chromium-only — Safari and
 * Firefox never fire it, so `available` simply stays false there and the button never
 * renders. That's a graceful absence (those browsers have their own native "Add to Home
 * Screen" / "Install" affordance in the address bar), not something to work around.
 */
@Injectable({ providedIn: 'root' })
export class InstallPromptService {
  private deferredEvent: BeforeInstallPromptEvent | null = null;
  readonly available = signal(false);

  constructor(private readonly analytics: AnalyticsService) {
    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      this.deferredEvent = event as BeforeInstallPromptEvent;
      this.available.set(true);
    });
    window.addEventListener('appinstalled', () => {
      this.deferredEvent = null;
      this.available.set(false);
      this.analytics.trackEvent('pwa_installed');
    });
  }

  async promptInstall(): Promise<void> {
    const event = this.deferredEvent;
    if (!event) return;
    this.deferredEvent = null;
    this.available.set(false);
    await event.prompt();
    await event.userChoice;
  }
}
