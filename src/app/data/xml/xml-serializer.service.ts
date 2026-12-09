import { Injectable } from '@angular/core';
import { Pipeline, PipelineMeta } from '../models/pipeline.model';
import { SourceRef } from '../models/source.model';
import { ReplacePair, Step, refKey } from '../models/step.model';
import { HashService } from './hash.service';

const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>\n';

/**
 * Pipeline -> XML, using the browser's native XMLSerializer/DOM APIs (no XML library
 * dependency — attribute/text values are escaped automatically by the DOM, avoiding
 * hand-rolled escaping bugs).
 *
 * The integrity hash covers a canonical JSON representation of {meta, sources, steps}
 * rather than the literal generated XML text: re-serializing DOM to a string isn't
 * guaranteed byte-identical across parse/re-serialize round-trips (attribute ordering,
 * self-closing tags, etc. can legitimately differ), which would make a markup-text hash
 * unreliable. Hashing the semantic content instead makes tamper-evidence robust to that.
 */
@Injectable({ providedIn: 'root' })
export class XmlSerializerService {
  constructor(private readonly hashService: HashService) {}

  async serialize(pipeline: Pipeline): Promise<string> {
    const doc = document.implementation.createDocument(null, 'columnwisePipeline', null);
    const root = doc.documentElement;
    root.setAttribute('id', pipeline.id);
    root.setAttribute('version', pipeline.version);
    root.setAttribute('xmlns:xsi', 'http://www.w3.org/2001/XMLSchema-instance');
    root.setAttribute('xsi:noNamespaceSchemaLocation', 'pipeline.xsd');

    root.appendChild(buildMeta(doc, pipeline.meta));
    root.appendChild(buildSources(doc, pipeline.sources));
    root.appendChild(buildSteps(doc, pipeline.steps));
    root.appendChild(await buildIntegrity(doc, pipeline, this.hashService));

    return XML_DECLARATION + new XMLSerializer().serializeToString(doc);
  }
}

/** Same canonical payload used by both serializer and parser to compute/verify the hash. */
export function integrityPayload(pipeline: Pick<Pipeline, 'meta' | 'sources' | 'steps'>): string {
  return JSON.stringify({ meta: pipeline.meta, sources: pipeline.sources, steps: pipeline.steps });
}

function buildMeta(doc: Document, meta: PipelineMeta): Element {
  const el = doc.createElement('meta');
  el.setAttribute('name', meta.name);
  el.setAttribute('createdAt', meta.createdAt);
  el.setAttribute('columnwiseVersion', meta.columnwiseVersion);
  return el;
}

function buildSources(doc: Document, sources: SourceRef[]): Element {
  const el = doc.createElement('sources');
  for (const s of sources) {
    const sourceEl = doc.createElement('source');
    sourceEl.setAttribute('id', s.id);
    sourceEl.setAttribute('name', s.name);
    sourceEl.setAttribute('expectedRowCount', String(s.expectedRowCount));
    sourceEl.setAttribute('expectedColumnCount', String(s.expectedColumnCount));

    const columnsEl = doc.createElement('columns');
    for (const col of s.expectedColumns) {
      const colEl = doc.createElement('column');
      colEl.setAttribute('name', col.name);
      colEl.setAttribute('type', col.type);
      if (col.label) colEl.setAttribute('label', col.label);
      if (col.unit) colEl.setAttribute('unit', col.unit);
      if (col.decimalSeparator) colEl.setAttribute('decimalSeparator', col.decimalSeparator);
      if (col.thousandsSeparator) colEl.setAttribute('thousandsSeparator', col.thousandsSeparator);
      if (col.localeDetected !== undefined) colEl.setAttribute('localeDetected', String(col.localeDetected));
      if (col.confidence !== undefined) colEl.setAttribute('confidence', String(col.confidence));
      if (col.empty) colEl.setAttribute('empty', String(col.empty));
      columnsEl.appendChild(colEl);
    }
    sourceEl.appendChild(columnsEl);
    el.appendChild(sourceEl);
  }
  return el;
}

function buildSteps(doc: Document, steps: Step[]): Element {
  const el = doc.createElement('steps');
  for (const step of steps) {
    el.appendChild(buildStep(doc, step));
  }
  return el;
}

function buildStep(doc: Document, step: Step): Element {
  const el = doc.createElement('step');
  el.setAttribute('id', step.id);
  if (step.name) el.setAttribute('name', step.name);
  el.setAttribute('type', step.type);

  if (step.type === 'derive') {
    el.setAttribute('input', refKey(step.input));
    el.setAttribute('mode', step.mode);
    el.setAttribute('targetColumn', step.targetColumnName);
    el.setAttribute('expression', step.expression);
    if (step.dropSourceColumns.length) el.setAttribute('dropColumns', step.dropSourceColumns.join(','));
    el.setAttribute('quarantineOnError', String(step.quarantineOnError));
  } else if (step.type === 'join') {
    el.setAttribute('left', refKey(step.left));
    el.setAttribute('right', refKey(step.right));
    el.setAttribute('cardinality', step.cardinality);
    el.setAttribute('joinType', step.joinType);
    el.setAttribute('confirmed', String(step.confirmed));
    el.appendChild(buildKeyList(doc, 'leftKeys', step.leftKeys));
    el.appendChild(buildKeyList(doc, 'rightKeys', step.rightKeys));
  } else if (step.type === 'selectColumns') {
    el.setAttribute('input', refKey(step.input));
    el.setAttribute('selectMode', step.mode);
    el.appendChild(buildColumnList(doc, 'columns', step.columns));
  } else if (step.type === 'filter') {
    el.setAttribute('input', refKey(step.input));
    el.setAttribute('filterMode', step.mode);
    el.setAttribute('column', step.column);
    el.setAttribute('operator', step.operator);
    el.setAttribute('compareValue', step.compareValue);
    el.setAttribute('caseSensitive', String(step.caseSensitive));
    el.setAttribute('expression', step.expression);
  } else if (step.type === 'replace') {
    el.setAttribute('input', refKey(step.input));
    el.setAttribute('scope', step.scope);
    el.setAttribute('column', step.column);
    el.setAttribute('matchMode', step.matchMode);
    el.setAttribute('caseSensitive', String(step.caseSensitive));
    el.appendChild(buildPairList(doc, step.pairs));
  } else if (step.type === 'setTypes') {
    el.setAttribute('input', refKey(step.input));
    const typesEl = doc.createElement('types');
    for (const spec of step.columns) {
      const colEl = doc.createElement('column');
      colEl.setAttribute('name', spec.name);
      colEl.setAttribute('type', spec.type);
      if (spec.decimalSeparator) colEl.setAttribute('decimalSeparator', spec.decimalSeparator);
      if (spec.thousandsSeparator !== undefined) colEl.setAttribute('thousandsSeparator', spec.thousandsSeparator);
      if (spec.unit) colEl.setAttribute('unit', spec.unit);
      typesEl.appendChild(colEl);
    }
    el.appendChild(typesEl);
  } else if (step.type === 'rename') {
    el.setAttribute('input', refKey(step.input));
    el.appendChild(buildPairList(doc, step.renames));
  } else if (step.type === 'dedupe') {
    el.setAttribute('input', refKey(step.input));
    el.setAttribute('compareMode', step.compareMode);
    el.setAttribute('keep', step.keep);
    el.setAttribute('ignoreCaseAndSpaces', String(step.ignoreCaseAndSpaces));
    el.appendChild(buildColumnList(doc, 'columns', step.columns));
  } else {
    el.setAttribute('input', refKey(step.input));
    el.appendChild(buildColumnList(doc, 'groupBy', step.groupBy));
    for (const metric of step.metrics) {
      const metricEl = doc.createElement('metric');
      metricEl.setAttribute('column', metric.column);
      metricEl.setAttribute('aggregations', metric.aggregations.join(','));
      if (metric.ciDisplay) metricEl.setAttribute('ciDisplay', metric.ciDisplay);
      el.appendChild(metricEl);
    }
  }

  return el;
}

function buildKeyList(doc: Document, tag: string, names: string[]): Element {
  const el = doc.createElement(tag);
  for (const name of names) {
    const keyEl = doc.createElement('key');
    keyEl.setAttribute('name', name);
    el.appendChild(keyEl);
  }
  return el;
}

function buildPairList(doc: Document, pairs: ReplacePair[]): Element {
  const el = doc.createElement('pairs');
  for (const pair of pairs) {
    const pairEl = doc.createElement('pair');
    pairEl.setAttribute('from', pair.from);
    pairEl.setAttribute('to', pair.to);
    el.appendChild(pairEl);
  }
  return el;
}

function buildColumnList(doc: Document, tag: string, names: string[]): Element {
  const el = doc.createElement(tag);
  for (const name of names) {
    const colEl = doc.createElement('column');
    colEl.setAttribute('name', name);
    el.appendChild(colEl);
  }
  return el;
}

async function buildIntegrity(doc: Document, pipeline: Pipeline, hashService: HashService): Promise<Element> {
  const hash = await hashService.sha256Hex(integrityPayload(pipeline));
  const el = doc.createElement('integrity');
  el.setAttribute('algorithm', hash ? 'SHA-256' : 'none');
  el.setAttribute('hash', hash ?? '');
  return el;
}
