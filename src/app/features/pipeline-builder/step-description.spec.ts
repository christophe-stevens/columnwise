import { describe, expect, it } from 'vitest';
import { describeStep } from './step-description';
import { DedupeStep, FilterStep, JoinStep, RenameStep, SetTypesStep } from '../../data/models/step.model';
import { ExecutedStep } from '../../data/models/pipeline.model';
import { Table } from '../../data/models/table.model';

const ctx = { refLabel: () => 'visits.csv' };
const rows = (count: number): Table => ({ columns: [], rows: Array.from({ length: count }, () => []) });
const input = { kind: 'source' as const, sourceId: 'a' };

describe('describeStep', () => {
  it('says how many duplicate rows were removed and kept, by ID', () => {
    const step: DedupeStep = { id: 's', type: 'dedupe', input, compareMode: 'onlyThese', columns: ['patient_id'], keep: 'first', ignoreCaseAndSpaces: false };
    const ex: ExecutedStep = { stepId: 's', output: rows(9848), diagnostics: { removedRowCount: 152, duplicateGroupCount: 100, blankKeyRowCount: 0 } };
    expect(describeStep(step, ex, ctx)).toEqual({ title: 'Remove duplicate rows by patient_id', result: '152 removed, 9,848 kept', needsSetup: false });
  });

  it('asks for the ID column when deduplicating on no columns', () => {
    const step: DedupeStep = { id: 's', type: 'dedupe', input, compareMode: 'onlyThese', columns: [], keep: 'first', ignoreCaseAndSpaces: false };
    expect(describeStep(step, undefined, ctx)).toMatchObject({ needsSetup: true, result: 'Choose the ID column(s)' });
  });

  it('describes a filter with kept and removed counts', () => {
    const step: FilterStep = { id: 's', type: 'filter', input, mode: 'column', column: 'age', operator: 'gt', compareValue: '30', caseSensitive: true, expression: '' };
    const ex: ExecutedStep = { stepId: 's', output: rows(1200), diagnostics: { excludedRowCount: 300 } };
    expect(describeStep(step, ex, ctx)).toMatchObject({ title: 'Keep rows where age is greater than "30"', result: '1,200 kept, 300 removed' });
  });

  it('names a single rename and counts several', () => {
    const one: RenameStep = { id: 's', type: 'rename', input, renames: [{ from: 'Patient ID', to: 'patient_id' }] };
    expect(describeStep(one, undefined, ctx).title).toBe('Rename Patient ID to patient_id');
    const many: RenameStep = { ...one, renames: [{ from: 'A', to: 'a' }, { from: 'B', to: 'b' }, { from: 'C', to: '' }] };
    expect(describeStep(many, undefined, ctx).title).toBe('Rename 2 columns');
  });

  it('asks for confirmation on an unconfirmed merge, with the expected row count', () => {
    const step: JoinStep = { id: 's', type: 'join', left: input, right: input, leftKeys: ['id'], rightKeys: ['id'], cardinality: 'one-to-one', joinType: 'left', confirmed: false };
    const ex: ExecutedStep = {
      stepId: 's',
      output: rows(0),
      blocked: true,
      diagnostics: { cardinalityHolds: true, cardinalityWarning: null, expectedOutputRowCount: 12, unmatchedLeftRowCount: 0, unmatchedRightRowCount: 0, matchedPairs: 12 }
    };
    expect(describeStep(step, ex, ctx)).toEqual({ title: 'Merge with visits.csv on id', result: 'Check and confirm: 12 rows expected', needsSetup: true });
  });

  it('describes Set column types with set-aside and kept counts', () => {
    const step: SetTypesStep = { id: 's', type: 'setTypes', input, columns: [{ name: 'age', type: 'numeric' }, { name: 'id', type: 'string' }] };
    const ex: ExecutedStep = { stepId: 's', output: rows(119), diagnostics: { setAsideRowCount: 4, mismatches: [] } };
    expect(describeStep(step, ex, ctx)).toEqual({ title: 'Set the type of 1 column', result: '4 set aside, 119 kept', needsSetup: false });
    expect(describeStep({ ...step, columns: [] }, undefined, ctx).needsSetup).toBe(true);
  });
});
