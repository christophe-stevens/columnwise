import { describe, expect, it } from 'vitest';
import { currentOutput } from './current-output';
import { Source } from '../models/source.model';
import { Table } from '../models/table.model';
import { DedupeStep } from '../models/step.model';

const t = (rows: number): Table => ({ columns: [], rows: Array.from({ length: rows }, () => []) });
const source = (id: string, rows: number): Source => ({ id, name: `${id}.csv`, addedAt: '', delimiter: ',', table: t(rows), fileMeta: { sizeBytes: 0, lastModified: 0 } });
const step: DedupeStep = { id: 's1', type: 'dedupe', input: { kind: 'source', sourceId: 'a' }, compareMode: 'allColumns', columns: [], keep: 'first', ignoreCaseAndSpaces: false };

describe('currentOutput', () => {
  it('is the file itself when there are no steps (convert = load + download)', () => {
    const out = currentOutput([source('a', 5)], [], { steps: new Map(), finalTable: null });
    expect(out.label).toBe('a.csv');
    expect(out.sourceId).toBe('a');
    expect(out.table?.rows.length).toBe(5);
  });

  it('is the pipeline result once there are steps', () => {
    const final = t(3);
    const out = currentOutput([source('a', 5)], [step], { steps: new Map([['s1', { stepId: 's1', output: final }]]), finalTable: final });
    expect(out).toEqual({ table: final, label: 'Pipeline result', reason: null });
  });

  it('explains which step needs setup when the result is blocked', () => {
    const out = currentOutput([source('a', 5)], [step], { steps: new Map([['s1', { stepId: 's1', output: t(0), blocked: true }]]), finalTable: null });
    expect(out.reason).toBe('Finish setting up step 1 to see the result.');
  });
});
