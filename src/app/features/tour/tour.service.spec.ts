import { describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { TOUR_STOPS, TOUR_STORAGE_KEY, TourService, TourStorage } from './tour.service';
import { AnalyticsService } from '../../core/analytics.service';

function setup(storage: TourStorage | null = new Map<string, string>() as unknown as TourStorage) {
  const trackEvent = vi.fn();
  TestBed.configureTestingModule({ providers: [{ provide: AnalyticsService, useValue: { trackEvent } }] });
  const tour = TestBed.inject(TourService);
  tour.useStorage(storage);
  return { tour, trackEvent };
}

function memoryStorage(): TourStorage & { data: Record<string, string> } {
  const data: Record<string, string> = {};
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
}

describe('TourService', () => {
  it('has the seven stops in the agreed order, the last three tagged Licence', () => {
    expect(TOUR_STOPS.map((s) => s.title)).toEqual(['Add files', 'Add steps', 'Your pipeline', 'Download your file', 'Save pipeline', 'Download pipeline', 'Load a pipeline']);
    expect(TOUR_STOPS.filter((s) => s.licence).length).toBe(3);
  });

  it('auto-starts once, then remembers completion', () => {
    const storage = memoryStorage();
    const { tour, trackEvent } = setup(storage);
    expect(tour.shouldAutoStart()).toBe(true);
    tour.start({ task: 'convert' });
    for (let i = 0; i < TOUR_STOPS.length; i++) tour.next();
    expect(tour.active()).toBe(false);
    expect(storage.data[TOUR_STORAGE_KEY]).toBe('completed');
    expect(tour.shouldAutoStart()).toBe(false);
    expect(trackEvent).toHaveBeenCalledWith('tour_started', { task: 'convert' });
    expect(trackEvent).toHaveBeenCalledWith('tour_completed');
    expect(trackEvent.mock.calls.filter(([e]) => e === 'tour_step_completed').length).toBe(7);
  });

  it('remembers a skip and reports where it happened', () => {
    const storage = memoryStorage();
    const { tour, trackEvent } = setup(storage);
    tour.start();
    tour.next();
    tour.close();
    expect(storage.data[TOUR_STORAGE_KEY]).toBe('skipped');
    expect(trackEvent).toHaveBeenCalledWith('tour_skipped', { step: 2 });
  });

  it('previous() never goes before the first stop', () => {
    const { tour } = setup();
    tour.start();
    tour.previous();
    expect(tour.index()).toBe(0);
  });

  it('survives storage that throws, and then does not auto-start', () => {
    const throwing: TourStorage = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    const { tour } = setup(throwing);
    expect(tour.shouldAutoStart()).toBe(false);
    tour.start();
    expect(() => tour.close()).not.toThrow();
  });
});
