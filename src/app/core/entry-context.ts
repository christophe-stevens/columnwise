import { TemplateKind } from '../data/models/template.model';

/**
 * The tasks a landing page can open the workspace for (/app/?task=<task>). Each matches a
 * landing page slug, so task and entry page read the same in analytics.
 */
export const ENTRY_TASKS = [
  'convert',
  'open-spss',
  'open-sas',
  'open-stata',
  'open-r',
  'remove-duplicates',
  'merge',
  'data-management',
  'codebook'
] as const;
export type EntryTask = (typeof ENTRY_TASKS)[number];

export interface EntryParams {
  task: EntryTask | null;
  /** Path of the landing page the visitor came from, e.g. "/open-spss/". Only a short,
   *  plain path is accepted: it is sent to analytics, so nothing user-typed may pass. */
  entryPage: string | null;
  /** "or try with example data" link: load the task's example files on open. */
  example: boolean;
  /** A file was dropped on the landing page and is waiting in IndexedDB. */
  handoff: boolean;
}

const ENTRY_PAGE_RE = /^\/[a-z0-9\-/]{0,60}$/;

/** Unknown or malformed values are ignored (null/false): a bad link should never break
 *  the workspace, only fail to preconfigure it. */
export function parseEntryParams(search: string): EntryParams {
  const q = new URLSearchParams(search);
  const rawTask = q.get('task');
  const rawEntry = q.get('entry_page');
  return {
    task: rawTask && (ENTRY_TASKS as readonly string[]).includes(rawTask) ? (rawTask as EntryTask) : null,
    entryPage: rawEntry && ENTRY_PAGE_RE.test(rawEntry) ? rawEntry : null,
    example: q.get('example') === '1',
    handoff: q.get('handoff') === '1'
  };
}

/** The existing one-step templates a task maps onto (null = no step to preconfigure). */
export function templateForTask(task: EntryTask | null): TemplateKind | null {
  switch (task) {
    case 'remove-duplicates':
      return 'dedupe-by-id';
    case 'merge':
      return 'merge';
    default:
      return null;
  }
}

/** Fabricated example files (public/sample-data/) loaded for each task's "try with example
 *  data" link. The statistical-format files are synthetic test fixtures, same data in each. */
export function exampleFilesForTask(task: EntryTask | null): string[] {
  switch (task) {
    case 'merge':
      return ['patients.csv', 'visits.csv'];
    case 'open-spss':
      return ['example.sav'];
    case 'open-sas':
      return ['example.xpt'];
    case 'open-stata':
      return ['example.dta'];
    case 'open-r':
      return ['example.rds'];
    default:
      return ['survey-example.csv'];
  }
}
