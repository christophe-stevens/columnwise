import { describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { SwUpdate } from '@angular/service-worker';
import { AppUpdateService } from './app-update.service';
import { PipelineStore } from '../data/store/pipeline-store';
import { Source } from '../data/models/source.model';

function setup() {
  const versionUpdates = new Subject<{ type: string }>();
  const sw = { isEnabled: true, versionUpdates, checkForUpdate: vi.fn().mockResolvedValue(true), activateUpdate: vi.fn().mockResolvedValue(true) };
  TestBed.configureTestingModule({ providers: [{ provide: SwUpdate, useValue: sw }] });
  const svc = TestBed.inject(AppUpdateService);
  const reload = vi.fn();
  svc.reload = reload;
  svc.start();
  return { svc, sw, versionUpdates, reload, store: TestBed.inject(PipelineStore) };
}

describe('AppUpdateService', () => {
  it('checks for an update on start', () => {
    const { sw } = setup();
    expect(sw.checkForUpdate).toHaveBeenCalled();
  });

  it('reloads into the new version straight away when no file is open', async () => {
    const { versionUpdates, reload, sw } = setup();
    versionUpdates.next({ type: 'VERSION_READY' });
    await Promise.resolve();
    await Promise.resolve();
    expect(sw.activateUpdate).toHaveBeenCalled();
    expect(reload).toHaveBeenCalled();
  });

  it('never reloads away open files: offers a reload instead', () => {
    const { versionUpdates, reload, svc, store } = setup();
    store.addSource({ id: 'a', name: 'a.csv', addedAt: '', delimiter: ',', table: { columns: [], rows: [] }, fileMeta: { sizeBytes: 0, lastModified: 0 } } as Source);
    versionUpdates.next({ type: 'VERSION_READY' });
    expect(reload).not.toHaveBeenCalled();
    expect(svc.updateReady()).toBe(true);
  });

  it('does nothing without a service worker (dev, tests, unsupported browsers)', () => {
    TestBed.configureTestingModule({});
    expect(() => TestBed.inject(AppUpdateService).start()).not.toThrow();
  });
});
