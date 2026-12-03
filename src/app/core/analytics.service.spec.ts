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

  it('forwards begin_checkout params (currency, value, plan) unchanged, plus task and entry_page', () => {
    const gtag = vi.fn();
    window.gtag = gtag;
    new AnalyticsService().trackEvent('begin_checkout', { currency: 'GBP', value: 39, plan: 'annual' });
    expect(gtag).toHaveBeenCalledWith('event', 'begin_checkout', { task: 'none', entry_page: 'direct', currency: 'GBP', value: 39, plan: 'annual' });
  });
});

describe('AnalyticsService: parameters', () => {
  afterEach(() => {
    delete (window as { gtag?: unknown }).gtag;
  });

  const entry = (task: string | null, entryPage: string | null) =>
    ({ params: { task, entryPage, example: false, handoff: false } }) as unknown as import('./entry-context.service').EntryContextService;

  it('adds task and entry_page to file_loaded, tour_started and begin_checkout', () => {
    const gtag = vi.fn();
    window.gtag = gtag;
    const svc = new AnalyticsService(entry('open-spss', '/open-spss/'));
    svc.trackEvent('file_loaded', { format: 'sav' });
    svc.trackEvent('tour_started');
    svc.trackEvent('begin_checkout', { currency: 'GBP', value: 39, plan: 'annual' });
    svc.trackEvent('action_applied', { action: 'filter' });
    expect(gtag).toHaveBeenNthCalledWith(1, 'event', 'file_loaded', { task: 'open-spss', entry_page: '/open-spss/', format: 'sav' });
    expect(gtag).toHaveBeenNthCalledWith(2, 'event', 'tour_started', { task: 'open-spss', entry_page: '/open-spss/' });
    expect(gtag).toHaveBeenNthCalledWith(3, 'event', 'begin_checkout', { task: 'open-spss', entry_page: '/open-spss/', currency: 'GBP', value: 39, plan: 'annual' });
    expect(gtag).toHaveBeenNthCalledWith(4, 'event', 'action_applied', { action: 'filter' });
  });

  it('defaults the context for a direct visit', () => {
    const gtag = vi.fn();
    window.gtag = gtag;
    new AnalyticsService().trackEvent('file_loaded');
    expect(gtag).toHaveBeenCalledWith('event', 'file_loaded', { task: 'none', entry_page: 'direct' });
  });

  it('never sends anything that looks like a file name, column name or value', () => {
    const gtag = vi.fn();
    window.gtag = gtag;
    new AnalyticsService().trackEvent('action_applied', {
      action: 'My Patients.csv',
      column: 'patient_id',
      to: 'number'
    } as Record<string, string>);
    expect(gtag).toHaveBeenCalledWith('event', 'action_applied', { to: 'number' });
  });
});
