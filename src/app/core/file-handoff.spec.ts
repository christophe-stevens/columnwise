import { describe, expect, it } from 'vitest';
import { HANDOFF_MAX_AGE_MS, freshHandoffFiles } from './file-handoff';

describe('freshHandoffFiles', () => {
  const file = new File(['a,b\n1,2\n'], 'x.csv');

  it('returns the files of a fresh record', () => {
    expect(freshHandoffFiles({ files: [file], createdAt: 1000 }, 2000)).toEqual([file]);
  });

  it('drops a stale record (an abandoned drop must not reappear later)', () => {
    expect(freshHandoffFiles({ files: [file], createdAt: 0 }, HANDOFF_MAX_AGE_MS + 1)).toEqual([]);
  });

  it('tolerates junk', () => {
    expect(freshHandoffFiles(undefined, 0)).toEqual([]);
    expect(freshHandoffFiles({ files: ['not a file'], createdAt: 0 }, 0)).toEqual([]);
    expect(freshHandoffFiles({ files: [file], createdAt: 5000 }, 0)).toEqual([]);
  });
});
