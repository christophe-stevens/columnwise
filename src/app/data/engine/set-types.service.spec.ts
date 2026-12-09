import { describe, expect, it } from 'vitest';
import { SetTypesService, mismatchSentence } from './set-types.service';
import { buildSourceTable } from '../parsing/table-builder';
import { TypeInferenceService } from '../parsing/type-inference.service';
import { SetTypesStep } from '../models/step.model';
import { tableToCsv } from '../util/export-helpers';
import { PipelineRunnerService } from './pipeline-runner.service';
import { DeriveService } from './derive.service';
import { JoinService } from './join.service';
import { AggregateService } from './aggregate.service';
import { SelectColumnsService } from './select-columns.service';
import { FilterService } from './filter.service';
import { ReplaceService } from './replace.service';
import { DedupeService } from './dedupe.service';
import { ExpressionEvaluatorService } from '../expression/expression-evaluator.service';
import { RenameService } from './rename.service';
import { Source } from '../models/source.model';

const ti = new TypeInferenceService();
const header = ['id', 'age', 'visit', 'consent'];
const rows = [
  ['R0001', '34', '2026-01-12', 'yes'],
  ['R0002', 'unknown', '2026-02-30x', 'no'],
  ['R0003', '45y', '2026-03-01', 'yes'],
  ['R0004', '', '2026-03-02', 'no'],
  ...Array.from({ length: 30 }, (_, i) => [`R${1000 + i}`, String(20 + i), '2026-04-01', i % 2 ? 'yes' : 'no'])
];
// Loaded losslessly, as a simple task would.
const input = buildSourceTable(header, rows, ti, { autoType: false }).table;
const step = (columns: SetTypesStep['columns']): SetTypesStep => ({ id: 's', type: 'setTypes', input: { kind: 'source', sourceId: 'a' }, columns });

describe('SetTypesService', () => {
  const svc = new SetTypesService(ti);

  it('guesses types from the data, IDs stay text', () => {
    const guessed = svc.guess(input);
    expect(guessed.map((g) => [g.name, g.type])).toEqual([
      ['id', 'string'],
      ['age', 'numeric'],
      ['visit', 'date'],
      ['consent', 'boolean']
    ]);
  });

  it('sets aside rows that do not fit, with real examples, and keeps every other row', () => {
    const result = svc.execute(input, step([{ name: 'age', type: 'numeric' }, { name: 'visit', type: 'date' }]));
    // R0002 breaks two columns but is one row; R0003 breaks one.
    expect(result.setAside.rows.length).toBe(2);
    expect(result.output.rows.length).toBe(rows.length - 2);
    expect(result.mismatches.map(mismatchSentence)).toEqual([
      "Column 'age': 'unknown' and '45y' are not numbers.",
      "Column 'visit': '2026-02-30x' is not a date."
    ]);
  });

  it('types the kept values but exports them exactly as written', () => {
    const result = svc.execute(input, step([{ name: 'age', type: 'numeric' }, { name: 'consent', type: 'boolean' }]));
    expect(result.output.rows[0][1].value).toBe(34);
    expect(result.output.rows[0][3].value).toBe(true);
    expect(tableToCsv(result.output).split('\n')[1]).toBe('R0001,34,2026-01-12,yes');
  });

  it('leaves columns that are not listed untouched', () => {
    const result = svc.execute(input, step([{ name: 'age', type: 'string' }]));
    expect(result.setAside.rows.length).toBe(0);
    expect(result.output.columns[0]).toBe(input.columns[0]);
  });

  it('runs inside a pipeline: set-aside rows land in the step quarantine', () => {
    const runner = new PipelineRunnerService(
      new DeriveService(new ExpressionEvaluatorService(), ti),
      new JoinService(),
      new AggregateService(),
      new SelectColumnsService(),
      new FilterService(new ExpressionEvaluatorService(), ti),
      new ReplaceService(ti),
      new DedupeService(),
      new RenameService(),
      svc
    );
    const source: Source = { id: 'a', name: 'a.csv', addedAt: '', delimiter: ',', table: input, fileMeta: { sizeBytes: 0, lastModified: 0 } };
    const run = runner.run([source], [step([{ name: 'age', type: 'numeric' }])]);
    const ex = run.steps.get('s')!;
    expect(ex.quarantine?.rows.length).toBe(2);
    expect(run.finalTable?.rows.length).toBe(rows.length - 2);
  });
});
