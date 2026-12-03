import { Injectable, signal } from '@angular/core';

/** Why the licence offer opened: the free step limit, or a licensed pipeline action. */
export type OfferReason = 'limit' | 'save' | 'download' | 'load';

@Injectable({ providedIn: 'root' })
export class OfferService {
  readonly reason = signal<OfferReason | null>(null);

  open(reason: OfferReason): void {
    this.reason.set(reason);
  }

  close(): void {
    this.reason.set(null);
  }
}
