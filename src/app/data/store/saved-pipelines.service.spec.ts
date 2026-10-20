import { beforeEach, describe, expect, it } from 'vitest';
import { SavedPipelinesService } from './saved-pipelines.service';
import { XmlSerializerService } from '../xml/xml-serializer.service';
import { XmlParserService } from '../xml/xml-parser.service';
import { HashService } from '../xml/hash.service';
import { Pipeline } from '../models/pipeline.model';

function makePipeline(id: string, name: string): Pipeline {
  return {
    id,
    version: '1.0',
    meta: { name, createdAt: '2026-07-29T00:00:00.000Z', columnwiseVersion: '1.0.0' },
    sources: [],
    steps: []
  };
}

function makeService(): SavedPipelinesService {
  const hash = new HashService();
  return new SavedPipelinesService(new XmlSerializerService(hash), new XmlParserService(hash));
}

describe('SavedPipelinesService', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('starts empty', () => {
    expect(makeService().list()).toEqual([]);
  });

  it('saves and lists a pipeline by summary', async () => {
    const svc = makeService();
    await svc.save(makePipeline('p1', 'My Pipeline'));
    const list = svc.list();
    expect(list.length).toBe(1);
    expect(list[0].id).toBe('p1');
    expect(list[0].name).toBe('My Pipeline');
  });

  it('loads a saved pipeline back with matching id and name', async () => {
    const svc = makeService();
    await svc.save(makePipeline('p1', 'My Pipeline'));
    const loaded = svc.load('p1');
    expect(loaded?.id).toBe('p1');
    expect(loaded?.meta.name).toBe('My Pipeline');
  });

  it('returns null for an unknown id', () => {
    expect(makeService().load('nope')).toBeNull();
  });

  it('re-saving the same pipeline id updates it in place rather than duplicating', async () => {
    const svc = makeService();
    await svc.save(makePipeline('p1', 'First name'));
    await svc.save(makePipeline('p1', 'Second name'));
    const list = svc.list();
    expect(list.length).toBe(1);
    expect(list[0].name).toBe('Second name');
  });

  it('renames a saved pipeline, updating both the list entry and the reloaded meta.name', async () => {
    const svc = makeService();
    await svc.save(makePipeline('p1', 'Original'));
    await svc.rename('p1', 'Renamed');
    expect(svc.list()[0].name).toBe('Renamed');
    // Regression: rename() previously only relabeled the outer summary, leaving the stored
    // XML's <meta name="..."> stale, so load() kept returning the old name.
    expect(svc.load('p1')?.meta.name).toBe('Renamed');
  });

  it('removes a saved pipeline', async () => {
    const svc = makeService();
    await svc.save(makePipeline('p1', 'A'));
    await svc.save(makePipeline('p2', 'B'));
    svc.remove('p1');
    const list = svc.list();
    expect(list.length).toBe(1);
    expect(list[0].id).toBe('p2');
  });

  it('sorts by savedAt, newest first', async () => {
    // Two real saves can land in the same millisecond (timestamps come from Date.now()),
    // which would make an order assertion based on wall-clock timing flaky — so seed
    // localStorage directly with explicit, unambiguous timestamps instead.
    const svc = makeService();
    await svc.save(makePipeline('p1', 'Older'));
    await svc.save(makePipeline('p2', 'Newer'));
    const raw = JSON.parse(localStorage.getItem('columnwise.savedPipelines')!);
    raw.find((e: { id: string }) => e.id === 'p1').savedAt = '2020-01-01T00:00:00.000Z';
    raw.find((e: { id: string }) => e.id === 'p2').savedAt = '2026-01-01T00:00:00.000Z';
    localStorage.setItem('columnwise.savedPipelines', JSON.stringify(raw));

    expect(svc.list().map((s) => s.id)).toEqual(['p2', 'p1']);
  });
});
