import { Injectable, signal } from '@angular/core';

/**
 * Backs the "you're offline, everything still works" badge — the PWA's actual proof of the
 * privacy claim, replacing "open your Network tab" with something a non-technical user can
 * just see happen. `navigator.onLine` can be a false positive (reports "online" on a captive
 * portal with no real connectivity) but never a false negative, which is the direction that
 * matters here: we'd rather risk not showing the badge than show it while still connected.
 */
@Injectable({ providedIn: 'root' })
export class OfflineStatusService {
  readonly offline = signal(!navigator.onLine);

  constructor() {
    window.addEventListener('online', () => this.offline.set(false));
    window.addEventListener('offline', () => this.offline.set(true));
  }
}
