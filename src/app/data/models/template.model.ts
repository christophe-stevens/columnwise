export type TemplateKind = 'merge' | 'split' | 'aggregate' | 'key-check' | 'dedupe' | 'dedupe-by-id' | 'harmonise-names';

const VALID_KINDS: readonly TemplateKind[] = ['merge', 'split', 'aggregate', 'key-check', 'dedupe', 'dedupe-by-id', 'harmonise-names'];

/** Unknown/typo values are silently ignored (return null) — a bad ?template= param should
 *  never crash the workspace, just fail to preconfigure anything. */
export function parseTemplateParam(raw: string | null): TemplateKind | null {
  if (!raw) return null;
  return (VALID_KINDS as readonly string[]).includes(raw) ? (raw as TemplateKind) : null;
}

/** How many sources are needed before a template can be materialized into a real step. */
export function requiredSourceCount(kind: TemplateKind): number {
  return kind === 'merge' ? 2 : 1;
}

/**
 * Pure decision logic for PipelineBuilder's materialization effect, extracted so the actual
 * "when do we act" rule is unit-testable without fighting Angular's effect() scheduling in
 * tests. A template only ever materializes over an empty pipeline, and only once its
 * source-count requirement is met.
 */
export function shouldMaterializeTemplate(
  kind: TemplateKind | null,
  currentStepCount: number,
  currentSourceCount: number
): kind is TemplateKind {
  if (!kind) return false;
  if (currentStepCount > 0) return false;
  return currentSourceCount >= requiredSourceCount(kind);
}

export const TEMPLATE_BANNER_TEXT: Record<TemplateKind, string> = {
  merge: 'Add two files to get started; we’ll set up your merge step for you.',
  split: 'Add a file to get started; we’ll set up a derive step for you.',
  aggregate: 'Add a file to get started; we’ll set up a group-by step for you.',
  'key-check': 'Add a file to get started; we’ll set up a duplicate-key check for you.',
  dedupe: 'Add a file to get started; we’ll set up a remove-duplicates step for you.',
  'dedupe-by-id': 'Add a file to get started; we’ll set up “Remove duplicate rows by ID” for you.',
  'harmonise-names': 'Add a file to get started; we’ll harmonise its column names for you.'
};
