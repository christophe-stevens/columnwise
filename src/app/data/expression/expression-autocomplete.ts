import { FUNCTION_NAMES } from './expression-tokens';

export interface ExpressionSuggestion {
  label: string;
  kind: 'column' | 'function';
}

const TOKEN_PREFIX_RE = /[A-Za-z0-9_]*$/;

/**
 * Needs no AST awareness: scans backward from the cursor for the identifier-like token
 * currently being typed, then filters function names and column names by prefix.
 */
export function getExpressionSuggestions(
  text: string,
  cursorPos: number,
  availableColumns: string[]
): ExpressionSuggestion[] {
  const textBeforeCursor = text.slice(0, cursorPos);
  const match = TOKEN_PREFIX_RE.exec(textBeforeCursor);
  const prefix = (match?.[0] ?? '').toLowerCase();
  if (prefix === '') return [];

  const columnMatches: ExpressionSuggestion[] = availableColumns
    .filter((c) => c.toLowerCase().startsWith(prefix))
    .map((c) => ({ label: c, kind: 'column' as const }));

  const functionMatches: ExpressionSuggestion[] = FUNCTION_NAMES.filter((f) =>
    f.toLowerCase().startsWith(prefix)
  ).map((f) => ({ label: f, kind: 'function' as const }));

  return [...columnMatches, ...functionMatches];
}
