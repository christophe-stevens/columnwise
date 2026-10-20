import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { OfflineStatusService } from './offline-status.service';

describe('OfflineStatusService', () => {
  let originalOnLine: boolean;

  beforeEach(() => {
    originalOnLine = navigator.onLine;
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'onLine', { value: originalOnLine, configurable: true });
  });

  it('reflects navigator.onLine at construction time', () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    expect(new OfflineStatusService().offline()).toBe(true);

    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
    expect(new OfflineStatusService().offline()).toBe(false);
  });

  it('flips to offline/online as the matching window events fire', () => {
    const svc = new OfflineStatusService();
    window.dispatchEvent(new Event('offline'));
    expect(svc.offline()).toBe(true);

    window.dispatchEvent(new Event('online'));
    expect(svc.offline()).toBe(false);
  });
});
