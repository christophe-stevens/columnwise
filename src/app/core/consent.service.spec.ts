import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConsentService } from './consent.service';

describe('ConsentService', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('starts undecided when nothing is stored', () => {
    expect(new ConsentService().choice()).toBeNull();
  });

  it('grant() sets and persists "granted"', () => {
    const svc = new ConsentService();
    svc.grant();
    expect(svc.choice()).toBe('granted');
    expect(new ConsentService().choice()).toBe('granted');
  });

  it('decline() sets and persists "denied"', () => {
    const svc = new ConsentService();
    svc.decline();
    expect(svc.choice()).toBe('denied');
    expect(new ConsentService().choice()).toBe('denied');
  });

  it('reset() clears the choice back to undecided, including in storage', () => {
    const svc = new ConsentService();
    svc.grant();
    svc.reset();
    expect(svc.choice()).toBeNull();
    expect(new ConsentService().choice()).toBeNull();
  });
});

describe('ConsentService: Consent Mode v2 updates', () => {
  afterEach(() => {
    localStorage.clear();
    delete (window as { gtag?: unknown }).gtag;
  });

  const all = (state: string) => ({ ad_storage: state, analytics_storage: state, ad_user_data: state, ad_personalization: state });

  it('grant() sends a consent update granting all four types', () => {
    const gtag = vi.fn();
    window.gtag = gtag;
    new ConsentService().grant();
    expect(gtag).toHaveBeenCalledWith('consent', 'update', all('granted'));
  });

  it('decline() and reset() send a consent update denying all four types', () => {
    const gtag = vi.fn();
    window.gtag = gtag;
    const svc = new ConsentService();
    svc.decline();
    svc.reset();
    expect(gtag).toHaveBeenNthCalledWith(1, 'consent', 'update', all('denied'));
    expect(gtag).toHaveBeenNthCalledWith(2, 'consent', 'update', all('denied'));
  });

  it('does not throw when the tag is not present (e.g. blocked by an ad blocker)', () => {
    expect(() => new ConsentService().grant()).not.toThrow();
  });
});
