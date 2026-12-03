import { Component, DestroyRef, ElementRef, afterRenderEffect, inject, signal, viewChild } from '@angular/core';
import { TourService } from './tour.service';

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

const PAD = 6;
const CARD_WIDTH = 320;
const GAP = 12;

/**
 * Spotlight + card for the guided tour. Deliberately non-blocking: the spotlight ignores
 * pointer events and the card is a non-modal dialog, so the tool stays fully usable while
 * the tour is open. Esc closes it; focus moves to the card on each stop so screen readers
 * announce it.
 */
@Component({
  selector: 'app-guided-tour',
  templateUrl: './guided-tour.html',
  styleUrl: './guided-tour.css',
  host: { '(document:keydown.escape)': 'onEscape()' }
})
export class GuidedTour {
  protected readonly tour = inject(TourService);
  private readonly card = viewChild<ElementRef<HTMLElement>>('card');
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');

  protected readonly spot = signal<Box | null>(null);
  protected readonly cardPos = signal<{ top: number; left: number } | null>(null);
  protected readonly docked = signal(false);

  constructor() {
    const reposition = () => this.position();
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    });

    // On every stop: bring the real element into view, measure it, move focus to the card.
    afterRenderEffect(() => {
      const stop = this.tour.stop();
      if (!stop) {
        this.spot.set(null);
        return;
      }
      const el = document.getElementById(stop.target);
      el?.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior });
      this.position();
      this.heading()?.nativeElement.focus({ preventScroll: true });
    });
  }

  private position(): void {
    const stop = this.tour.stop();
    if (!stop) return;
    const el = document.getElementById(stop.target);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (!el) {
      this.spot.set(null);
      this.docked.set(true);
      return;
    }
    const r = el.getBoundingClientRect();
    this.spot.set({ top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 });

    // Narrow screens: dock the card to the bottom instead of chasing the element.
    if (vw < 640) {
      this.docked.set(true);
      return;
    }
    this.docked.set(false);
    const cardH = this.card()?.nativeElement.offsetHeight ?? 180;
    const below = r.bottom + GAP + cardH <= vh;
    const top = below ? r.bottom + GAP : Math.max(GAP, r.top - GAP - cardH);
    const left = Math.min(Math.max(GAP, r.left), vw - CARD_WIDTH - GAP);
    this.cardPos.set({ top, left });
  }

  protected onEscape(): void {
    if (this.tour.active()) this.tour.close();
  }
}
