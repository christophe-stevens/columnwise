import { describe, expect, it } from 'vitest';
import { FilterService } from './filter.service';
import { ExpressionEvaluatorService } from '../expression/expression-evaluator.service';
import { TypeInferenceService } from '../parsing/type-inference.service';
import { Table } from '../models/table.model';
import { FilterStep } from '../models/step.model';

function sampleTable(): Table {
  return {
    columns: [
      { name: 'name', type: 'string', confidence: 100, empty: false },
      { name: 'price', type: 'numeric', confidence: 100, empty: false }
    ],
    rows: [
      [{ raw: 'Widget', value: 'Widget' }, { raw: '10', value: 10 }],
      [{ raw: 'Gadget', value: 'Gadget' }, { raw: '', value: null }],
      [{ raw: 'WIDGET-XL', value: 'WIDGET-XL' }, { raw: '25', value: 25 }]
    ]
  };
}

function step(overrides: Partial<FilterStep>): FilterStep {
  return {
    id: 's1',
    type: 'filter',
    input: { kind: 'source', sourceId: 'x' },
    mode: 'column',
    column: 'price',
    operator: 'eq',
    compareValue: '',
    caseSensitive: true,
    expression: '',
    ...overrides
  };
}

describe('FilterService', () => {
  const service = new FilterService(new ExpressionEvaluatorService(), new TypeInferenceService());

  it('column mode: gt keeps only rows whose numeric value is greater', () => {
    const result = service.execute(sampleTable(), step({ column: 'price', operator: 'gt', compareValue: '10' }));
    expect(result.output.rows.map((r) => r[0].value)).toEqual(['WIDGET-XL']);
    expect(result.excluded.rows.length).toBe(2);
  });

  it('column mode: contains is case-sensitive by default', () => {
    const result = service.execute(sampleTable(), step({ column: 'name', operator: 'contains', compareValue: 'widget', caseSensitive: true }));
    expect(result.output.rows.length).toBe(0);
  });

  it('column mode: contains ignores case when caseSensitive is false', () => {
    const result = service.execute(sampleTable(), step({ column: 'name', operator: 'contains', compareValue: 'widget', caseSensitive: false }));
    expect(result.output.rows.map((r) => r[0].value)).toEqual(['Widget', 'WIDGET-XL']);
  });

  it('column mode: isEmpty matches a blank raw cell, not just a null value', () => {
    const result = service.execute(sampleTable(), step({ column: 'price', operator: 'isEmpty', compareValue: '' }));
    expect(result.output.rows.map((r) => r[0].value)).toEqual(['Gadget']);
  });

  it('column mode: gt/lt/gte/lte never match when either side is null', () => {
    const result = service.execute(sampleTable(), step({ column: 'price', operator: 'gte', compareValue: '0' }));
    // the row with a blank/null price is excluded even though 0 is a very low bar
    expect(result.excluded.rows.some((r) => r[0].value === 'Gadget')).toBe(true);
  });

  it('expression mode keeps rows where the expression is truthy, propagating null as falsy', () => {
    const result = service.execute(sampleTable(), step({ mode: 'expression', expression: 'price > 5' }));
    expect(result.output.rows.map((r) => r[0].value)).toEqual(['Widget', 'WIDGET-XL']);
  });

  it('excluded table has the same column shape as the output table', () => {
    const result = service.execute(sampleTable(), step({ column: 'price', operator: 'gt', compareValue: '10' }));
    expect(result.excluded.columns).toEqual(result.output.columns);
  });
});
