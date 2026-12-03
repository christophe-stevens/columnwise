import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnalyticsService } from './analytics.service';

describe('AnalyticsService', () => {
  afterEach(() => {
    delete (window as { gtag?: unknown }).gtag;
  });

  it('does nothing (and does not throw) when the Google tag is absent', () => {
    expect(() => new AnalyticsService().trackEvent('file_loaded')).not.toThrow();
  });

  it('forwards events to gtag whatever the consent state: Consent Mode decides what Google keeps', () => {
    const gtag = vi.fn();
    window.gtag = gtag;
    new AnalyticsService().trackEvent('recipe_downloaded');
    expect(gtag).toHaveBeenCalledWith('event', 'recipe_downloaded', undefined);
  });

  it('forwards begin_checkout params (currency, value, plan) unchanged', () => {
    const gtag = vi.fn();
    window.gtag = gtag;
    new AnalyticsService().trackEvent('begin_checkout', { currency: 'GBP', value: 39, plan: 'annual' });
    expect(gtag).toHaveBeenCalledWith('event', 'begin_checkout', { currency: 'GBP', value: 39, plan: 'annual' });
  });
});
