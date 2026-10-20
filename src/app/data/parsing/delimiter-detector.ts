import { Delimiter } from '../models/source.model';

/**
 * Ported from landing/app.js detectDelimiter/countUnquoted — same heuristic, same tuning:
 * sample the first 10 non-empty lines, count each candidate delimiter outside quoted spans,
 * and prefer a delimiter whose count is consistent across every sampled line.
 */
export function detectDelimiter(text: string): Delimiter {
  const sampleLines = text
    .split(/\r\n|\n|\r/)
    .slice(0, 10)
    .filter((l) => l.length > 0);

  const candidates: Delimiter[] = ['\t', ',', ';', '|'];
  let best: Delimiter = ',';
  let bestScore = -1;

  for (const d of candidates) {
    const counts = sampleLines.map((line) => countUnquoted(line, d));
    if (!counts.length) continue;
    const first = counts[0];
    if (first === 0) continue;
    const consistent = counts.every((c) => c === first);
    const score = consistent ? first * 100 : first;
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }

  return best;
}

export function countUnquoted(line: string, delimiter: string): number {
  let count = 0;
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === delimiter && !inQuotes) {
      count++;
    }
  }
  return count;
}
