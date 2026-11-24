import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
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
import { FileLoaderService } from '../parsing/file-loader.service';
import { XlsxLoaderService } from '../parsing/xlsx-loader.service';
import { CsvParserService } from '../parsing/csv-parser.service';
import { Source, toSourceRef } from '../models/source.model';
import { DedupeStep, DeriveStep } from '../models/step.model';
import { Table } from '../models/table.model';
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

describe('dedupe: CSV vs XLSX, and export -> import -> re-run', () => {
  // The last two rows have blank name/dob (exercising dedupe's blank-key handling) but keep
  // an email value so the row stays part of one connected block in the xlsx sheet — table
  // detection (table-detector.ts) correctly treats a row that's blank in *every* column as
  // disconnected scrap rather than part of the table, which a fully-blank row genuinely is.
  const ROWS: string[][] = [
    ['name', 'dob', 'email', 'phone'],
    ['Ada Lovelace', '1815-12-10', 'Ada@Example.com', ''],
    ['Grace Hopper', '1906-12-09', 'grace@example.com', '555-0102'],
    ['Ada Lovelace', '1815-12-10', ' ada@example.com', '555-0101'],
    ['Ada Lovelace', '1815-12-11', 'ada@example.com', ''],
    ['', '', 'unknown@example.com', '555-0199'],
    ['', '', 'unknown@example.com', '555-0199']
  ];

  function csvFile(): File {
    const text = ROWS.map((r) => r.join(',')).join('\n') + '\n';
    return new File([text], 'people.csv', { type: 'text/csv' });
  }

  function xlsxFile(): File {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(ROWS), 'Sheet1');
    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    return new File([buffer], 'people.xlsx');
  }

  const raws = (t: Table) => t.rows.map((r) => r.map((c) => c.raw));

  it('gives identical results for a CSV and an XLSX of the same data, before and after a saved-recipe re-run', async () => {
    const typeInference = new TypeInferenceService();
    const csvLoad = await new FileLoaderService(new CsvParserService(), typeInference).load(csvFile());
    const xlsxLoad = await new XlsxLoaderService(typeInference).readWorkbook(xlsxFile());
    if (!csvLoad.ok || !xlsxLoad.ok) throw new Error('fixture failed to load');
    const csvSource = csvLoad.source;
    const xlsxSource = xlsxLoad.candidates[0].buildSource();

    const dedupe: DedupeStep = {
      id: 's1',
      type: 'dedupe',
      input: { kind: 'source', sourceId: csvSource.id },
      compareMode: 'onlyThese',
      columns: ['name', 'dob'],
      keep: 'mostComplete',
      ignoreCaseAndSpaces: true
    };
    const runner = makeRunner();
    const run = (source: Source, steps = [dedupe]) => runner.run([{ ...source, id: csvSource.id }], steps).steps.get('s1')!;

    const fromCsv = run(csvSource);
    expect(raws(fromCsv.output)).toEqual([
      ['Grace Hopper', '1906-12-09', 'grace@example.com', '555-0102'],
      ['Ada Lovelace', '1815-12-10', ' ada@example.com', '555-0101'],
      ['Ada Lovelace', '1815-12-11', 'ada@example.com', ''],
      ['', '', 'unknown@example.com', '555-0199'],
      ['', '', 'unknown@example.com', '555-0199']
    ]);
    expect(fromCsv.diagnostics).toEqual({ removedRowCount: 1, duplicateGroupCount: 1, blankKeyRowCount: 2 });
    expect(fromCsv.output.rows.length + fromCsv.quarantine!.rows.length).toBe(ROWS.length - 1);

    const fromXlsx = run(xlsxSource);
    expect(raws(fromXlsx.output)).toEqual(raws(fromCsv.output));
    expect(raws(fromXlsx.quarantine!)).toEqual(raws(fromCsv.quarantine!));

    const hashService = new HashService();
    const pipeline: Pipeline = {
      id: 'pl-dedupe',
      version: '1.0',
      meta: { name: 'People', createdAt: '2026-11-02T00:00:00.000Z', columnwiseVersion: '1.0.0' },
      sources: [toSourceRef(csvSource)],
      steps: [dedupe]
    };
    const reimported = new XmlParserService(hashService).parse(await new XmlSerializerService(hashService).serialize(pipeline));
    for (const source of [csvSource, xlsxSource]) {
      const attached = reattachSource({ ...source, id: 'fresh-id' }, reimported.sources[0]);
      const rerun = runner.run([attached], reimported.steps).steps.get('s1')!;
      expect(raws(rerun.output)).toEqual(raws(fromCsv.output));
      expect(rerun.diagnostics).toEqual(fromCsv.diagnostics);
    }
  });
});
