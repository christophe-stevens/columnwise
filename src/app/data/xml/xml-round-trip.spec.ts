import { beforeEach, describe, expect, it } from 'vitest';
import { XmlSerializerService } from './xml-serializer.service';
import { XmlParserService, XmlParseError } from './xml-parser.service';
import { HashService } from './hash.service';
import { Pipeline } from '../models/pipeline.model';
import { DeriveStep, JoinStep, AggregateStep, SelectColumnsStep, FilterStep, ReplaceStep, DedupeStep, RenameStep, SetTypesStep } from '../models/step.model';

function buildSamplePipeline(): Pipeline {
  const derive: DeriveStep = {
    id: 's1',
    type: 'derive',
    input: { kind: 'source', sourceId: 'src1' },
    mode: 'newColumn',
    targetColumnName: 'total',
    expression: 'ROUND(price * qty, 2)',
    dropSourceColumns: [],
    quarantineOnError: true
  };

  const join: JoinStep = {
    id: 's2',
    type: 'join',
    left: { kind: 'step', stepId: 's1' },
    right: { kind: 'source', sourceId: 'src2' },
    leftKeys: ['custId'],
    rightKeys: ['id'],
    cardinality: 'many-to-one',
    joinType: 'left',
    confirmed: true
  };

  const aggregate: AggregateStep = {
    id: 's3',
    type: 'aggregate',
    input: { kind: 'step', stepId: 's2' },
    groupBy: ['region'],
    metrics: [{ column: 'total', aggregations: ['sum', 'mean', 'ci95'], ciDisplay: 'twoColumns' }]
  };

  const selectColumns: SelectColumnsStep = {
    id: 's4',
    type: 'selectColumns',
    input: { kind: 'step', stepId: 's3' },
    mode: 'keep',
    columns: ['region', 'total_sum']
  };

  const filter: FilterStep = {
    id: 's5',
    type: 'filter',
    input: { kind: 'step', stepId: 's4' },
    mode: 'column',
    column: 'total_sum',
    operator: 'gt',
    compareValue: '100',
    caseSensitive: false,
    expression: ''
  };

  const replace: ReplaceStep = {
    id: 's6',
    type: 'replace',
    input: { kind: 'step', stepId: 's5' },
    scope: 'oneColumn',
    column: 'region',
    matchMode: 'wholeCell',
    caseSensitive: true,
    pairs: [{ from: 'east', to: 'East' }, { from: 'west', to: 'West' }]
  };

  const setTypes: SetTypesStep = {
    id: 's9',
    type: 'setTypes',
    input: { kind: 'step', stepId: 's8' },
    columns: [
      { name: 'total', type: 'numeric', decimalSeparator: ',', thousandsSeparator: '.', unit: '€' },
      { name: 'Region name', type: 'string' }
    ]
  };

  const rename: RenameStep = {
    id: 's8',
    type: 'rename',
    input: { kind: 'step', stepId: 's7' },
    renames: [{ from: 'region', to: 'Region name' }, { from: 'total_sum', to: 'total' }]
  };

  const dedupe: DedupeStep = {
    id: 's7',
    type: 'dedupe',
    input: { kind: 'step', stepId: 's6' },
    compareMode: 'allExcept',
    columns: ['total_sum'],
    keep: 'mostComplete',
    ignoreCaseAndSpaces: true
  };

  return {
    id: 'pl-1',
    version: '1.0',
    meta: { name: 'Sales Rollup', createdAt: '2026-07-28T00:00:00.000Z', columnwiseVersion: '1.0.0' },
    sources: [
      {
        id: 'src1',
        name: 'orders.csv',
        expectedRowCount: 4210,
        expectedColumnCount: 4,
        expectedColumns: [
          { name: 'orderId', type: 'string' },
          { name: 'custId', type: 'string' },
          { name: 'price', type: 'numeric' },
          { name: 'qty', type: 'numeric' }
        ]
      },
      {
        id: 'src2',
        name: 'customers.csv',
        expectedRowCount: 900,
        expectedColumnCount: 2,
        expectedColumns: [
          { name: 'id', type: 'string' },
          { name: 'region', type: 'string' }
        ]
      }
    ],
    steps: [derive, join, aggregate, selectColumns, filter, replace, dedupe, rename, setTypes]
  };
}

describe('XML round trip', () => {
  const hashService = new HashService();
  const serializer = new XmlSerializerService(hashService);
  const parser = new XmlParserService(hashService);
  let xml: string;

  beforeEach(async () => {
    xml = await serializer.serialize(buildSamplePipeline());
  });

  it('produces well-formed XML with the expected root and structure', () => {
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    expect(doc.querySelector('parsererror')).toBeNull();
    expect(doc.documentElement.tagName).toBe('columnwisePipeline');
    expect(doc.querySelectorAll('source').length).toBe(2);
    expect(doc.querySelectorAll('step').length).toBe(9);
    expect(doc.querySelector('integrity')).not.toBeNull();
  });

  it('round-trips to a deeply equal Pipeline object', () => {
    const original = buildSamplePipeline();
    const reparsed = parser.parse(xml);
    expect(reparsed).toEqual(original);
  });

  it('preserves step order and per-step-type fields exactly', () => {
    const reparsed = parser.parse(xml);
    expect(reparsed.steps.map((s) => s.type)).toEqual(['derive', 'join', 'aggregate', 'selectColumns', 'filter', 'replace', 'dedupe', 'rename', 'setTypes']);
    expect((reparsed.steps[7] as RenameStep).renames).toEqual([{ from: 'region', to: 'Region name' }, { from: 'total_sum', to: 'total' }]);

    const derive = reparsed.steps[0] as DeriveStep;
    expect(derive.expression).toBe('ROUND(price * qty, 2)');
    expect(derive.quarantineOnError).toBe(true);

    const join = reparsed.steps[1] as JoinStep;
    expect(join.leftKeys).toEqual(['custId']);
    expect(join.cardinality).toBe('many-to-one');

    const aggregate = reparsed.steps[2] as AggregateStep;
    expect(aggregate.metrics[0].aggregations).toEqual(['sum', 'mean', 'ci95']);
    expect(aggregate.metrics[0].ciDisplay).toBe('twoColumns');

    const selectColumns = reparsed.steps[3] as SelectColumnsStep;
    expect(selectColumns.mode).toBe('keep');
    expect(selectColumns.columns).toEqual(['region', 'total_sum']);

    const filter = reparsed.steps[4] as FilterStep;
    expect(filter.operator).toBe('gt');
    expect(filter.compareValue).toBe('100');
    expect(filter.caseSensitive).toBe(false);

    const replace = reparsed.steps[5] as ReplaceStep;
    expect(replace.pairs).toEqual([{ from: 'east', to: 'East' }, { from: 'west', to: 'West' }]);
    expect(replace.matchMode).toBe('wholeCell');

    const dedupe = reparsed.steps[6] as DedupeStep;
    expect(dedupe.compareMode).toBe('allExcept');
    expect(dedupe.columns).toEqual(['total_sum']);
    expect(dedupe.keep).toBe('mostComplete');
    expect(dedupe.ignoreCaseAndSpaces).toBe(true);
  });

  it('rejects malformed XML', () => {
    expect(() => parser.parse('<not-even-xml')).toThrow(XmlParseError);
  });

  it('rejects a step with a forward reference', () => {
    // s2 (join) legitimately references left="step:s1"; rewriting it to reference the
    // later step s3 (aggregate) makes it a forward reference, which must be rejected.
    const badXml = xml.replace('left="step:s1"', 'left="step:s3"');
    expect(badXml).not.toBe(xml);
    expect(() => parser.parse(badXml)).toThrow(XmlParseError);
  });

  it('rejects an unknown step type', () => {
    const badXml = xml.replace('type="derive"', 'type="transmogrify"');
    expect(() => parser.parse(badXml)).toThrow(XmlParseError);
  });

  it('round-trips the new optional per-column metadata (label/unit/locale/confidence)', async () => {
    const pipeline = buildSamplePipeline();
    pipeline.sources[0].expectedColumns[2] = {
      name: 'price',
      type: 'numeric',
      label: 'Unit price',
      unit: '£',
      decimalSeparator: '.',
      thousandsSeparator: ',',
      localeDetected: true,
      confidence: 97
    };
    const richXml = await serializer.serialize(pipeline);
    const reparsed = parser.parse(richXml);
    expect(reparsed.sources[0].expectedColumns[2]).toEqual(pipeline.sources[0].expectedColumns[2]);
  });

  it('writes empty="true" only for a genuinely empty column (false is the common case, omitted on the wire)', async () => {
    const pipeline = buildSamplePipeline();
    pipeline.sources[0].expectedColumns[3] = { name: 'qty', type: 'numeric', empty: true };
    const richXml = await serializer.serialize(pipeline);
    expect(richXml).toContain('empty="true"');
    const reparsed = parser.parse(richXml);
    expect(reparsed.sources[0].expectedColumns[3].empty).toBe(true);
  });

  it('reads a dedupe step exported before ignoreCaseAndSpaces existed as exact matching', () => {
    const legacyXml = xml.replace(/ ignoreCaseAndSpaces="true"/, '');
    expect(legacyXml).not.toBe(xml);
    const dedupe = parser.parse(legacyXml).steps[6] as DedupeStep;
    expect(dedupe.ignoreCaseAndSpaces).toBe(false);
  });

  it('rejects a replace step with zero pairs', () => {
    const badXml = xml.replace(/<pairs>.*?<\/pairs>/s, '<pairs></pairs>');
    expect(badXml).not.toBe(xml);
    expect(() => parser.parse(badXml)).toThrow(XmlParseError);
  });

  it('verifies integrity when a hash is present, or reports null when it is not checkable', async () => {
    const hashService = new HashService();
    const verdict = await parser.verifyIntegrity(xml);
    if (hashService.isAvailable()) {
      expect(verdict).toBe(true);
    } else {
      expect(verdict).toBeNull();
    }
  });

  it('detects a tampered hash when integrity checking is available', async () => {
    const hashService = new HashService();
    if (!hashService.isAvailable()) return; // nothing to verify in this environment
    const tampered = xml.replace('name="Sales Rollup"', 'name="Sales Rollup (tampered)"');
    const verdict = await parser.verifyIntegrity(tampered);
    expect(verdict).toBe(false);
  });
});
