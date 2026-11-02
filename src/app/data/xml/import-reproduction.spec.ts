import { describe, expect, it } from 'vitest';
import { XmlSerializerService } from './xml-serializer.service';
import { XmlParserService } from './xml-parser.service';
import { HashService } from './hash.service';
import { PipelineRunnerService } from '../engine/pipeline-runner.service';
import { DeriveService } from '../engine/derive.service';
import { JoinService } from '../engine/join.service';
import { AggregateService } from '../engine/aggregate.service';
import { SelectColumnsService } from '../engine/select-columns.service';
import { FilterService } from '../engine/filter.service';
import { ReplaceService } from '../engine/replace.service';
import { DedupeService } from '../engine/dedupe.service';
import { ExpressionEvaluatorService } from '../expression/expression-evaluator.service';
import { TypeInferenceService } from '../parsing/type-inference.service';
import { reattachSource } from '../parsing/reattach-source';
import { Source, toSourceRef } from '../models/source.model';
import { DeriveStep } from '../models/step.model';
import { Pipeline } from '../models/pipeline.model';

/**
 * End-to-end regression test for the export -> re-import -> reattach -> re-run flow.
 * Reproduces the exact bug reported in production: a reattached file gets a fresh id from
 * FileLoaderService, but the imported pipeline's steps still reference the *original*
 * source id from the exported spec. Without reattachSource() rewriting the id, every step
 * referencing that source comes back blocked ("input unavailable").
 */
function makeOriginalSource(id: string): Source {
  return {
    id,
    name: 'people.csv',
    addedAt: '2026-07-28T00:00:00.000Z',
    delimiter: ',',
    fileMeta: { sizeBytes: 40, lastModified: 0 },
    table: {
      columns: [
        { name: 'first_name', type: 'string', confidence: 100, empty: false },
        { name: 'last_name', type: 'string', confidence: 100, empty: false }
      ],
      rows: [
        [{ raw: 'Ada', value: 'Ada' }, { raw: 'Lovelace', value: 'Lovelace' }],
        [{ raw: 'Grace', value: 'Grace' }, { raw: 'Hopper', value: 'Hopper' }]
      ]
    }
  };
}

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

describe('export -> import -> reattach -> re-run', () => {
  it('reproduces the derive result once the reattached file is re-stamped with the original source id', async () => {
    const hashService = new HashService();
    const serializer = new XmlSerializerService(hashService);
    const parser = new XmlParserService(hashService);
    const runner = makeRunner();

    const originalSource = makeOriginalSource('original-src-id-abc');
    const derive: DeriveStep = {
      id: 's1',
      type: 'derive',
      input: { kind: 'source', sourceId: originalSource.id },
      mode: 'newColumn',
      targetColumnName: 'full_name',
      expression: 'CONCAT(CONCAT(first_name, " "), last_name)',
      dropSourceColumns: [],
      quarantineOnError: true
    };
    const pipeline: Pipeline = {
      id: 'pl-1',
      version: '1.0',
      meta: { name: 'People', createdAt: '2026-07-28T00:00:00.000Z', columnwiseVersion: '1.0.0' },
      sources: [toSourceRef(originalSource)],
      steps: [derive]
    };

    const xml = await serializer.serialize(pipeline);
    const reimported = parser.parse(xml);

    // Simulate re-uploading the same file: FileLoaderService always mints a fresh random id.
    const freshlyLoaded = makeOriginalSource('freshly-generated-id-xyz');

    // Without reattachment, the fresh id doesn't match what the imported steps reference —
    // this is the exact bug: the step comes back blocked.
    const brokenResult = runner.run([freshlyLoaded], reimported.steps);
    expect(brokenResult.steps.get('s1')!.blocked).toBe(true);

    // reattachSource() rewrites the id to match the SourceRef from the imported spec.
    const attached = reattachSource(freshlyLoaded, reimported.sources[0]);
    const fixedResult = runner.run([attached], reimported.steps);
    const executed = fixedResult.steps.get('s1')!;

    expect(executed.blocked).toBeUndefined();
    expect(executed.error).toBeUndefined();
    const nameColIdx = executed.output.columns.findIndex((c) => c.name === 'full_name');
    expect(executed.output.rows.map((r) => r[nameColIdx].value)).toEqual(['Ada Lovelace', 'Grace Hopper']);
  });
});
