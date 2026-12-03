import { describe, expect, it } from 'vitest';
import { PipelineRunnerService } from './pipeline-runner.service';
import { DeriveService } from './derive.service';
import { JoinService } from './join.service';
import { AggregateService } from './aggregate.service';
import { SelectColumnsService } from './select-columns.service';
import { FilterService } from './filter.service';
import { ReplaceService } from './replace.service';
import { DedupeService } from './dedupe.service';
import { ExpressionEvaluatorService } from '../expression/expression-evaluator.service';
import { TypeInferenceService } from '../parsing/type-inference.service';
import { Source } from '../models/source.model';
import { DeriveStep, JoinStep, AggregateStep, SelectColumnsStep, FilterStep, ReplaceStep, DedupeStep } from '../models/step.model';

function makeRunner(): PipelineRunnerService {
  return new PipelineRunnerService(
    new DeriveService(new ExpressionEvaluatorService(), new TypeInferenceService()),
    new JoinService(),
    new AggregateService(),
    new SelectColumnsService(),
    new FilterService(new ExpressionEvaluatorService(), new TypeInferenceService()),
    new ReplaceService(new TypeInferenceService()),
    new DedupeService()
  );
}

function ordersSource(): Source {
  return {
    id: 'src1',
    name: 'orders.csv',
    addedAt: '2026-07-28T00:00:00.000Z',
    delimiter: ',',
    fileMeta: { sizeBytes: 100, lastModified: 0 },
    table: {
      columns: [
        { name: 'custId', type: 'numeric', confidence: 100, empty: false },
        { name: 'price', type: 'numeric', confidence: 100, empty: false },
        { name: 'qty', type: 'numeric', confidence: 100, empty: false }
      ],
      rows: [
        [{ raw: '1', value: 1 }, { raw: '10', value: 10 }, { raw: '2', value: 2 }],
        [{ raw: '2', value: 2 }, { raw: '5', value: 5 }, { raw: '4', value: 4 }]
      ]
    }
  };
}

function customersSource(): Source {
  return {
    id: 'src2',
    name: 'customers.csv',
    addedAt: '2026-07-28T00:00:00.000Z',
    delimiter: ',',
    fileMeta: { sizeBytes: 100, lastModified: 0 },
    table: {
      columns: [
        { name: 'id', type: 'numeric', confidence: 100, empty: false },
        { name: 'region', type: 'string', confidence: 100, empty: false }
      ],
      rows: [
        [{ raw: '1', value: 1 }, { raw: 'east', value: 'east' }],
        [{ raw: '2', value: 2 }, { raw: 'west', value: 'west' }]
      ]
    }
  };
}

describe('PipelineRunnerService', () => {
  it('runs a single derive step over a source', () => {
    const runner = makeRunner();
    const derive: DeriveStep = {
      id: 's1',
      type: 'derive',
      input: { kind: 'source', sourceId: 'src1' },
      mode: 'newColumn',
      targetColumnName: 'total',
      expression: 'price * qty',
      dropSourceColumns: [],
      quarantineOnError: false
    };

    const result = runner.run([ordersSource()], [derive]);
    const executed = result.steps.get('s1')!;
    expect(executed.blocked).toBeUndefined();
    expect(executed.output.columns.map((c) => c.name)).toEqual(['custId', 'price', 'qty', 'total']);
    expect(executed.output.rows[0].at(-1)!.value).toBe(20);
    expect(result.finalTable).toBe(executed.output);
  });

  it('runs a full derive -> join -> aggregate chain', () => {
    const runner = makeRunner();
    const derive: DeriveStep = {
      id: 's1',
      type: 'derive',
      input: { kind: 'source', sourceId: 'src1' },
      mode: 'newColumn',
      targetColumnName: 'total',
      expression: 'price * qty',
      dropSourceColumns: [],
      quarantineOnError: false
    };
    const join: JoinStep = {
      id: 's2',
      type: 'join',
      left: { kind: 'step', stepId: 's1' },
      right: { kind: 'source', sourceId: 'src2' },
      leftKeys: ['custId'],
      rightKeys: ['id'],
      cardinality: 'many-to-one',
      joinType: 'inner',
      confirmed: true
    };
    const aggregate: AggregateStep = {
      id: 's3',
      type: 'aggregate',
      input: { kind: 'step', stepId: 's2' },
      groupBy: ['region'],
      metrics: [{ column: 'total', aggregations: ['sum'] }]
    };

    const result = runner.run([ordersSource(), customersSource()], [derive, join, aggregate]);
    const finalStep = result.steps.get('s3')!;
    expect(finalStep.blocked).toBeUndefined();
    expect(result.finalTable).toBe(finalStep.output);

    const eastRow = finalStep.output.rows.find((r) => r[finalStep.output.columns.findIndex((c) => c.name === 'region')].value === 'east')!;
    const sumIdx = finalStep.output.columns.findIndex((c) => c.name === 'total_sum');
    expect(eastRow[sumIdx].value).toBe(20); // custId 1: price 10 * qty 2
  });

  it('blocks an unconfirmed join but still reports its pre-merge diagnostics', () => {
    const runner = makeRunner();
    const join: JoinStep = {
      id: 's1',
      type: 'join',
      left: { kind: 'source', sourceId: 'src1' },
      right: { kind: 'source', sourceId: 'src2' },
      leftKeys: ['custId'],
      rightKeys: ['id'],
      cardinality: 'many-to-one',
      joinType: 'inner',
      confirmed: false
    };
    const result = runner.run([ordersSource(), customersSource()], [join]);
    const executed = result.steps.get('s1')!;
    expect(executed.blocked).toBe(true);
    expect(executed.diagnostics).toBeDefined();
    expect((executed.diagnostics as any).expectedOutputRowCount).toBe(2);
  });

  it('propagates blocked status to steps downstream of a blocked step', () => {
    const runner = makeRunner();
    const join: JoinStep = {
      id: 's1',
      type: 'join',
      left: { kind: 'source', sourceId: 'src1' },
      right: { kind: 'source', sourceId: 'src2' },
      leftKeys: ['custId'],
      rightKeys: ['id'],
      cardinality: 'many-to-one',
      joinType: 'inner',
      confirmed: false
    };
    const aggregate: AggregateStep = {
      id: 's2',
      type: 'aggregate',
      input: { kind: 'step', stepId: 's1' },
      groupBy: ['region'],
      metrics: [{ column: 'price', aggregations: ['sum'] }]
    };
    const result = runner.run([ordersSource(), customersSource()], [join, aggregate]);
    expect(result.steps.get('s2')!.blocked).toBe(true);
    expect(result.steps.get('s2')!.error).toBe('Waiting for an earlier step: finish setting it up first.');
    expect(result.finalTable).toBeNull();
  });

  it('blocks a step referencing a column dropped by an earlier step, with a specific error', () => {
    const runner = makeRunner();
    const derive: DeriveStep = {
      id: 's1',
      type: 'derive',
      input: { kind: 'source', sourceId: 'src1' },
      mode: 'newColumn',
      targetColumnName: 'total',
      expression: 'price * qty',
      dropSourceColumns: ['price'],
      quarantineOnError: false
    };
    const aggregate: AggregateStep = {
      id: 's2',
      type: 'aggregate',
      input: { kind: 'step', stepId: 's1' },
      groupBy: ['custId'],
      metrics: [{ column: 'price', aggregations: ['sum'] }] // 'price' no longer exists
    };
    const result = runner.run([ordersSource()], [derive, aggregate]);
    const executed = result.steps.get('s2')!;
    expect(executed.blocked).toBe(true);
    expect(executed.error).toContain('price');
  });

  it('runs a selectColumns step in drop mode, preserving original column order', () => {
    const runner = makeRunner();
    const select: SelectColumnsStep = {
      id: 's1',
      type: 'selectColumns',
      input: { kind: 'source', sourceId: 'src1' },
      mode: 'drop',
      columns: ['price']
    };
    const result = runner.run([ordersSource()], [select]);
    const executed = result.steps.get('s1')!;
    expect(executed.blocked).toBeUndefined();
    expect(executed.output.columns.map((c) => c.name)).toEqual(['custId', 'qty']);
  });

  it('runs a selectColumns step in keep mode, preserving original column order regardless of selection order', () => {
    const runner = makeRunner();
    const select: SelectColumnsStep = {
      id: 's1',
      type: 'selectColumns',
      input: { kind: 'source', sourceId: 'src1' },
      mode: 'keep',
      columns: ['qty', 'custId'] // deliberately out of order
    };
    const result = runner.run([ordersSource()], [select]);
    const executed = result.steps.get('s1')!;
    expect(executed.output.columns.map((c) => c.name)).toEqual(['custId', 'qty']);
  });

  it('runs a filter step in column mode, excluding non-matching rows to the quarantine slot', () => {
    const runner = makeRunner();
    const filter: FilterStep = {
      id: 's1',
      type: 'filter',
      input: { kind: 'source', sourceId: 'src1' },
      mode: 'column',
      column: 'price',
      operator: 'gt',
      compareValue: '7',
      caseSensitive: true,
      expression: ''
    };
    const result = runner.run([ordersSource()], [filter]);
    const executed = result.steps.get('s1')!;
    expect(executed.blocked).toBeUndefined();
    expect(executed.output.rows.length).toBe(1); // price 10 row only
    expect(executed.quarantine?.rows.length).toBe(1); // price 5 row excluded
    expect((executed.diagnostics as any).excludedRowCount).toBe(1);
  });

  it('runs a filter step in expression mode', () => {
    const runner = makeRunner();
    const filter: FilterStep = {
      id: 's1',
      type: 'filter',
      input: { kind: 'source', sourceId: 'src1' },
      mode: 'expression',
      column: '',
      operator: 'eq',
      compareValue: '',
      caseSensitive: true,
      expression: 'price > 7'
    };
    const result = runner.run([ordersSource()], [filter]);
    const executed = result.steps.get('s1')!;
    expect(executed.output.rows.length).toBe(1); // only the price-10 row
  });

  it('blocks a filter step with no column chosen in column mode', () => {
    const runner = makeRunner();
    const filter: FilterStep = {
      id: 's1',
      type: 'filter',
      input: { kind: 'source', sourceId: 'src1' },
      mode: 'column',
      column: '',
      operator: 'eq',
      compareValue: '',
      caseSensitive: true,
      expression: ''
    };
    const result = runner.run([ordersSource()], [filter]);
    expect(result.steps.get('s1')!.blocked).toBe(true);
  });

  it('runs a replace step that recodes a numeric column to string', () => {
    const runner = makeRunner();
    const replace: ReplaceStep = {
      id: 's1',
      type: 'replace',
      input: { kind: 'source', sourceId: 'src1' },
      scope: 'oneColumn',
      column: 'custId',
      matchMode: 'wholeCell',
      caseSensitive: true,
      pairs: [{ from: '1', to: 'Ada' }, { from: '2', to: 'Grace' }]
    };
    const result = runner.run([ordersSource()], [replace]);
    const executed = result.steps.get('s1')!;
    const idx = executed.output.columns.findIndex((c) => c.name === 'custId');
    expect(executed.output.columns[idx].type).toBe('string');
    expect(executed.output.rows.map((r) => r[idx].value)).toEqual(['Ada', 'Grace']);
    expect((executed.diagnostics as any).cellsChanged).toBe(2);
  });

  it('blocks a replace step with no pairs', () => {
    const runner = makeRunner();
    const replace: ReplaceStep = {
      id: 's1',
      type: 'replace',
      input: { kind: 'source', sourceId: 'src1' },
      scope: 'allColumns',
      column: '',
      matchMode: 'wholeCell',
      caseSensitive: true,
      pairs: []
    };
    const result = runner.run([ordersSource()], [replace]);
    expect(result.steps.get('s1')!.blocked).toBe(true);
  });

  it('runs a dedupe step, sending removed duplicates to the quarantine slot', () => {
    const runner = makeRunner();
    const source = ordersSource();
    source.table.rows.push([{ raw: '1', value: 1 }, { raw: '', value: null }, { raw: '9', value: 9 }]);
    const dedupe: DedupeStep = {
      id: 's1',
      type: 'dedupe',
      input: { kind: 'source', sourceId: 'src1' },
      compareMode: 'onlyThese',
      columns: ['custId'],
      keep: 'mostComplete',
      ignoreCaseAndSpaces: true
    };
    const result = runner.run([source], [dedupe]);
    const executed = result.steps.get('s1')!;
    expect(executed.output.rows.map((r) => r[1].raw)).toEqual(['10', '5']);
    expect(executed.quarantine!.rows.length).toBe(1);
    expect(executed.diagnostics).toEqual({ removedRowCount: 1, duplicateGroupCount: 1, blankKeyRowCount: 0 });
  });

  it('blocks a dedupe step that compares no columns', () => {
    const runner = makeRunner();
    const dedupe: DedupeStep = {
      id: 's1',
      type: 'dedupe',
      input: { kind: 'source', sourceId: 'src1' },
      compareMode: 'onlyThese',
      columns: [],
      keep: 'first',
      ignoreCaseAndSpaces: true
    };
    const result = runner.run([ordersSource()], [dedupe]);
    expect(result.steps.get('s1')!.blocked).toBe(true);
  });

  it('blocks a step whose input source was never loaded', () => {
    const runner = makeRunner();
    const derive: DeriveStep = {
      id: 's1',
      type: 'derive',
      input: { kind: 'source', sourceId: 'does-not-exist' },
      mode: 'newColumn',
      targetColumnName: 'x',
      expression: '1 + 1',
      dropSourceColumns: [],
      quarantineOnError: false
    };
    const result = runner.run([ordersSource()], [derive]);
    expect(result.steps.get('s1')!.blocked).toBe(true);
    expect(result.finalTable).toBeNull();
  });
});
