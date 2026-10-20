import { afterEach, describe, expect, it, vi } from 'vitest';
import { InstallPromptService } from './install-prompt.service';
import { AnalyticsService } from './analytics.service';
import { ConsentService } from './consent.service';

function makeService(): InstallPromptService {
  return new InstallPromptService(new AnalyticsService(new ConsentService()));
}

function makeBeforeInstallPromptEvent() {
  const event = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
  };
  event.prompt = vi.fn(async () => {});
  event.userChoice = Promise.resolve({ outcome: 'accepted' });
  return event;
}

describe('InstallPromptService', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('becomes available once beforeinstallprompt fires, and prevents the native mini-infobar', () => {
    const svc = makeService();
    const event = makeBeforeInstallPromptEvent();
    const preventDefault = vi.spyOn(event, 'preventDefault');

    window.dispatchEvent(event);

    expect(preventDefault).toHaveBeenCalled();
    expect(svc.available()).toBe(true);
  });

  it('prompts the deferred event and clears availability on promptInstall()', async () => {
    const svc = makeService();
    const event = makeBeforeInstallPromptEvent();
    window.dispatchEvent(event);

    await svc.promptInstall();

    expect(event.prompt).toHaveBeenCalledOnce();
    expect(svc.available()).toBe(false);
  });

  it('does nothing if prompted before any beforeinstallprompt event', async () => {
    const svc = makeService();
    await expect(svc.promptInstall()).resolves.toBeUndefined();
    expect(svc.available()).toBe(false);
  });

  it('clears availability when the app is installed', () => {
    const svc = makeService();
    window.dispatchEvent(makeBeforeInstallPromptEvent());
    expect(svc.available()).toBe(true);

    window.dispatchEvent(new Event('appinstalled'));
    expect(svc.available()).toBe(false);
  });

  it('tracks a pwa_installed analytics event when the app is installed, only if consent was granted', () => {
    const consent = new ConsentService();
    consent.grant();
    const analytics = new AnalyticsService(consent);
    const trackEvent = vi.spyOn(analytics, 'trackEvent');
    new InstallPromptService(analytics);

    window.dispatchEvent(new Event('appinstalled'));

    expect(trackEvent).toHaveBeenCalledWith('pwa_installed');
  });
});
