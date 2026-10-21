import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnalyticsService } from './analytics.service';
import { ConsentService } from './consent.service';

function clearGtagGlobals(): void {
  delete (window as { gtag?: unknown }).gtag;
  delete (window as { dataLayer?: unknown }).dataLayer;
}

describe('AnalyticsService', () => {
  beforeEach(() => {
    clearGtagGlobals();
  });

  afterEach(() => {
    localStorage.clear();
    clearGtagGlobals();
  });

  it('never calls gtag when consent has not been granted', () => {
    const svc = new AnalyticsService(new ConsentService());
    svc.trackEvent('workspace_opened');
    expect(window.gtag).toBeUndefined();
  });

  it('never calls gtag when consent was explicitly declined', () => {
    const consent = new ConsentService();
    consent.decline();
    const svc = new AnalyticsService(consent);
    svc.trackEvent('workspace_opened');
    expect(window.gtag).toBeUndefined();
  });

  it('loads gtag immediately for a returning visitor who already granted consent', () => {
    const consent = new ConsentService();
    consent.grant();
    new AnalyticsService(consent);
    expect(window.gtag).toBeTypeOf('function');
  });

  it('onConsentGranted() loads gtag for a visitor who just accepted the banner', () => {
    const consent = new ConsentService();
    const svc = new AnalyticsService(consent);
    expect(window.gtag).toBeUndefined();

    consent.grant();
    svc.onConsentGranted();
    expect(window.gtag).toBeTypeOf('function');
  });

  it('forwards a tracked event to gtag once consent is granted', () => {
    const consent = new ConsentService();
    consent.grant();
    const svc = new AnalyticsService(consent);
    const gtagSpy = vi.spyOn(window, 'gtag' as never);

    svc.trackEvent('recipe_downloaded');

    expect(gtagSpy).toHaveBeenCalledWith('event', 'recipe_downloaded', undefined);
  });

  it('forwards numeric event params (e.g. a checkout value) unchanged', () => {
    const consent = new ConsentService();
    consent.grant();
    const svc = new AnalyticsService(consent);
    const gtagSpy = vi.spyOn(window, 'gtag' as never);

    svc.trackEvent('begin_checkout', { currency: 'GBP', value: 39, plan: 'annual' });

    expect(gtagSpy).toHaveBeenCalledWith('event', 'begin_checkout', { currency: 'GBP', value: 39, plan: 'annual' });
  });
});
