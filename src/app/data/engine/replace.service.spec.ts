import { describe, expect, it } from 'vitest';
import { ReplaceService } from './replace.service';
import { TypeInferenceService } from '../parsing/type-inference.service';
import { Table } from '../models/table.model';
import { ReplaceStep } from '../models/step.model';

function sexTable(): Table {
  return {
    columns: [
      { name: 'id', type: 'numeric', confidence: 100, empty: false },
      { name: 'sex', type: 'numeric', confidence: 100, empty: false }
    ],
    rows: [
      [{ raw: '1', value: 1 }, { raw: '1', value: 1 }],
      [{ raw: '2', value: 2 }, { raw: '2', value: 2 }]
    ]
  };
}

function textTable(): Table {
  return {
    columns: [{ name: 'note', type: 'string', confidence: 100, empty: false }],
    rows: [[{ raw: 'I have a cat and a dog', value: 'I have a cat and a dog' }]]
  };
}

function step(overrides: Partial<ReplaceStep>): ReplaceStep {
  return {
    id: 's1',
    type: 'replace',
    input: { kind: 'source', sourceId: 'x' },
    scope: 'allColumns',
    column: '',
    matchMode: 'wholeCell',
    caseSensitive: true,
    pairs: [],
    ...overrides
  };
}

describe('ReplaceService', () => {
  const service = new ReplaceService(new TypeInferenceService());

  it('whole-cell recode flips a numeric column to string (the "1"/"2" -> "Male"/"Female" case)', () => {
    const result = service.execute(
      sexTable(),
      step({ scope: 'oneColumn', column: 'sex', pairs: [{ from: '1', to: 'Male' }, { from: '2', to: 'Female' }] })
    );
    const idx = result.output.columns.findIndex((c) => c.name === 'sex');
    expect(result.output.columns[idx].type).toBe('string');
    expect(result.output.rows.map((r) => r[idx].value)).toEqual(['Male', 'Female']);
    expect(result.cellsChanged).toBe(2);
  });

  it('whole-cell mode is first-match-wins when two pairs share a from', () => {
    const result = service.execute(
      sexTable(),
      step({ scope: 'oneColumn', column: 'sex', pairs: [{ from: '1', to: 'First' }, { from: '1', to: 'Second' }] })
    );
    const idx = result.output.columns.findIndex((c) => c.name === 'sex');
    expect(result.output.rows[0][idx].value).toBe('First');
  });

  it('whole-cell mode matches case-insensitively when caseSensitive is false', () => {
    const table: Table = { columns: [{ name: 'x', type: 'string', confidence: 100, empty: false }], rows: [[{ raw: 'CONFIRMED', value: 'CONFIRMED' }]] };
    const result = service.execute(
      table,
      step({ scope: 'oneColumn', column: 'x', caseSensitive: false, pairs: [{ from: 'confirmed', to: 'Yes, confirmed' }] })
    );
    expect(result.output.rows[0][0].raw).toBe('Yes, confirmed');
  });

  it('substring mode chains replacements in pair order', () => {
    const result = service.execute(
      textTable(),
      step({ matchMode: 'substring', pairs: [{ from: 'cat', to: 'dog' }, { from: 'dog', to: 'fish' }] })
    );
    // both "cat" and the original "dog" end up "fish" because pair 2 runs on pair 1's output
    expect(result.output.rows[0][0].raw).toBe('I have a fish and a fish');
  });

  it('substring mode treats an empty from as a no-op', () => {
    const result = service.execute(textTable(), step({ matchMode: 'substring', pairs: [{ from: '', to: 'x' }] }));
    expect(result.output.rows[0][0].raw).toBe('I have a cat and a dog');
    expect(result.cellsChanged).toBe(0);
  });

  it('scope "oneColumn" leaves other columns untouched', () => {
    const result = service.execute(
      sexTable(),
      step({ scope: 'oneColumn', column: 'sex', pairs: [{ from: '1', to: 'Male' }, { from: '2', to: 'Female' }] })
    );
    const idIdx = result.output.columns.findIndex((c) => c.name === 'id');
    expect(result.output.columns[idIdx].type).toBe('numeric');
    expect(result.output.rows.map((r) => r[idIdx].value)).toEqual([1, 2]);
  });

  it('cellsChanged only counts cells whose raw text actually changed', () => {
    const result = service.execute(sexTable(), step({ scope: 'oneColumn', column: 'sex', pairs: [{ from: '1', to: '1' }] }));
    expect(result.cellsChanged).toBe(0);
  });
});
