import { describe, expect, it } from 'vitest';
import { PipelineRunnerService } from './pipeline-runner.service';
import { DeriveService } from './derive.service';
import { JoinService } from './join.service';
import { AggregateService } from './aggregate.service';
import { ExpressionEvaluatorService } from '../expression/expression-evaluator.service';
import { TypeInferenceService } from '../parsing/type-inference.service';
import { Source } from '../models/source.model';
import { DeriveStep, JoinStep, AggregateStep } from '../models/step.model';

function makeRunner(): PipelineRunnerService {
  return new PipelineRunnerService(
    new DeriveService(new ExpressionEvaluatorService(), new TypeInferenceService()),
    new JoinService(),
    new AggregateService()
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
    expect(result.steps.get('s2')!.error).toMatch(/blocked|unavailable/);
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
