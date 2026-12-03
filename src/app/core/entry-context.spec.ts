import { describe, expect, it } from 'vitest';
import { exampleFilesForTask, parseEntryParams, templateForTask } from './entry-context';

describe('parseEntryParams', () => {
  it('reads a known task, entry page, example and handoff flags', () => {
    expect(parseEntryParams('?task=open-spss&entry_page=%2Fopen-spss%2F&example=1&handoff=1&gclid=abc')).toEqual({
      task: 'open-spss',
      entryPage: '/open-spss/',
      example: true,
      handoff: true
    });
  });

  it('ignores unknown tasks and anything but a short plain path as entry page', () => {
    const p = parseEntryParams('?task=delete-everything&entry_page=https://evil.example/x');
    expect(p.task).toBeNull();
    expect(p.entryPage).toBeNull();
    expect(parseEntryParams('?entry_page=/my%20file.sav').entryPage).toBeNull();
  });

  it('defaults to nothing for an empty query', () => {
    expect(parseEntryParams('')).toEqual({ task: null, entryPage: null, example: false, handoff: false });
  });
});

describe('task mappings', () => {
  it('maps tasks onto the existing one-step templates', () => {
    expect(templateForTask('remove-duplicates')).toBe('dedupe-by-id');
    expect(templateForTask('merge')).toBe('merge');
    expect(templateForTask('convert')).toBeNull();
  });

  it('gives merge two example files and each statistical task its own format', () => {
    expect(exampleFilesForTask('merge')).toEqual(['patients.csv', 'visits.csv']);
    expect(exampleFilesForTask('open-stata')).toEqual(['example.dta']);
    expect(exampleFilesForTask(null)).toEqual(['survey-example.csv']);
  });
});
