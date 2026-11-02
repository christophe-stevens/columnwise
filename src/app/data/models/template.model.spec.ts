import { describe, expect, it } from 'vitest';
import { parseTemplateParam, requiredSourceCount, shouldMaterializeTemplate } from './template.model';

describe('parseTemplateParam', () => {
  it('accepts every known template kind', () => {
    expect(parseTemplateParam('merge')).toBe('merge');
    expect(parseTemplateParam('split')).toBe('split');
    expect(parseTemplateParam('aggregate')).toBe('aggregate');
    expect(parseTemplateParam('key-check')).toBe('key-check');
    expect(parseTemplateParam('dedupe')).toBe('dedupe');
  });

  it('returns null for missing, empty, or unknown values, never throws', () => {
    expect(parseTemplateParam(null)).toBeNull();
    expect(parseTemplateParam('')).toBeNull();
    expect(parseTemplateParam('transpose')).toBeNull(); // not implemented yet, per plan
    expect(parseTemplateParam('MERGE')).toBeNull(); // case-sensitive, no typo-tolerance
    expect(parseTemplateParam('<script>')).toBeNull();
  });
});

describe('requiredSourceCount', () => {
  it('requires two sources for a merge (a join needs two real files)', () => {
    expect(requiredSourceCount('merge')).toBe(2);
  });

  it('requires just one source for split/aggregate/key-check', () => {
    expect(requiredSourceCount('split')).toBe(1);
    expect(requiredSourceCount('aggregate')).toBe(1);
    expect(requiredSourceCount('key-check')).toBe(1);
    expect(requiredSourceCount('dedupe')).toBe(1);
  });
});

describe('shouldMaterializeTemplate', () => {
  it('does nothing when there is no pending template', () => {
    expect(shouldMaterializeTemplate(null, 0, 5)).toBe(false);
  });

  it('never fires over an in-progress pipeline (steps already exist)', () => {
    expect(shouldMaterializeTemplate('split', 1, 5)).toBe(false);
    expect(shouldMaterializeTemplate('merge', 2, 5)).toBe(false);
  });

  it('waits for a single-source template until at least one source is loaded', () => {
    expect(shouldMaterializeTemplate('split', 0, 0)).toBe(false);
    expect(shouldMaterializeTemplate('split', 0, 1)).toBe(true);
    expect(shouldMaterializeTemplate('aggregate', 0, 1)).toBe(true);
    expect(shouldMaterializeTemplate('key-check', 0, 1)).toBe(true);
  });

  it('waits for a merge template until two sources are loaded (never a degenerate same-source join)', () => {
    expect(shouldMaterializeTemplate('merge', 0, 0)).toBe(false);
    expect(shouldMaterializeTemplate('merge', 0, 1)).toBe(false);
    expect(shouldMaterializeTemplate('merge', 0, 2)).toBe(true);
  });

  it('still fires once more sources than required are present', () => {
    expect(shouldMaterializeTemplate('merge', 0, 5)).toBe(true);
  });
});
