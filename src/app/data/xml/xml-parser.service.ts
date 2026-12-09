import { Injectable } from '@angular/core';
import { Pipeline, PipelineMeta } from '../models/pipeline.model';
import { SourceRef } from '../models/source.model';
import {
  AggKind,
  AggregateMetric,
  AggregateStep,
  Cardinality,
  CiDisplay,
  DedupeCompareMode,
  DedupeKeep,
  DedupeStep,
  DeriveStep,
  FilterOperator,
  FilterStep,
  JoinStep,
  JoinType,
  ReplaceMatchMode,
  ReplacePair,
  ReplaceScope,
  ReplaceStep,
  SelectColumnsStep,
  RenameStep,
  SetTypesStep,
  ColumnTypeSpec,
  Step,
  StepInputRef
} from '../models/step.model';
import { HashService } from './hash.service';
import { integrityPayload } from './xml-serializer.service';

export class XmlParseError extends Error {}

const COLUMN_TYPES = ['numeric', 'date', 'boolean', 'string'] as const;
const STEP_TYPES = ['derive', 'join', 'aggregate', 'selectColumns', 'filter', 'replace', 'dedupe', 'rename', 'setTypes'] as const;
const DEDUPE_COMPARE_MODES: readonly DedupeCompareMode[] = ['allColumns', 'allExcept', 'onlyThese'];
const DEDUPE_KEEPS: readonly DedupeKeep[] = ['first', 'mostComplete', 'leastComplete'];
const DERIVE_MODES = ['newColumn', 'transformInPlace'] as const;
const SELECT_MODES = ['keep', 'drop'] as const;
const REPLACE_SCOPES: readonly ReplaceScope[] = ['allColumns', 'oneColumn'];
const REPLACE_MATCH_MODES: readonly ReplaceMatchMode[] = ['wholeCell', 'substring'];
const FILTER_MODES = ['column', 'expression'] as const;
const FILTER_OPERATORS: readonly FilterOperator[] = [
  'eq',
  'neq',
  'gt',
  'lt',
  'gte',
  'lte',
  'contains',
  'notContains',
  'startsWith',
  'endsWith',
  'isEmpty',
  'isNotEmpty'
];
const CARDINALITIES: readonly Cardinality[] = ['one-to-one', 'one-to-many', 'many-to-one'];
const JOIN_TYPES: readonly JoinType[] = ['inner', 'left', 'right', 'full'];

/**
 * XML -> Pipeline, hand-validating structure since browsers have no native XSD validator
 * (schemas/pipeline.xsd documents the contract; this is what actually enforces it). Rejects
 * malformed XML, missing/invalid attributes, and forward references (a step may only
 * reference a source or an earlier step, never itself or a later one).
 */
@Injectable({ providedIn: 'root' })
export class XmlParserService {
  constructor(private readonly hashService: HashService) {}

  parse(xmlText: string): Pipeline {
    const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
    const parserError = doc.querySelector('parsererror');
    if (parserError) throw new XmlParseError(`Malformed XML: ${parserError.textContent}`);

    const root = doc.documentElement;
    if (root.tagName !== 'columnwisePipeline') {
      throw new XmlParseError(`Expected root element <columnwisePipeline>, got <${root.tagName}>`);
    }

    const id = requireAttr(root, 'id', 'columnwisePipeline');
    const version = requireAttr(root, 'version', 'columnwisePipeline');

    const metaEl = requireChild(root, 'meta');
    const meta: PipelineMeta = {
      name: requireAttr(metaEl, 'name', 'meta'),
      createdAt: requireAttr(metaEl, 'createdAt', 'meta'),
      columnwiseVersion: requireAttr(metaEl, 'columnwiseVersion', 'meta')
    };

    const sourcesEl = requireChild(root, 'sources');
    const sources: SourceRef[] = childElements(sourcesEl, 'source').map(parseSource);

    const declaredIds = new Set(sources.map((s) => `source:${s.id}`));

    const stepsEl = requireChild(root, 'steps');
    const steps: Step[] = [];
    for (const stepEl of childElements(stepsEl, 'step')) {
      const step = parseStep(stepEl, declaredIds);
      steps.push(step);
      declaredIds.add(`step:${step.id}`);
    }

    return { id, version, meta, sources, steps };
  }

  /**
   * Returns true/false when the stored hash can be checked, or null when there's nothing to
   * check (no integrity element, or crypto.subtle unavailable in this context — see
   * HashService). null is "unverifiable," not "tampered."
   */
  async verifyIntegrity(xmlText: string): Promise<boolean | null> {
    const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
    const integrityEl = doc.querySelector('integrity');
    const storedHash = integrityEl?.getAttribute('hash');
    const algorithm = integrityEl?.getAttribute('algorithm');
    if (!storedHash || algorithm !== 'SHA-256') return null;

    const pipeline = this.parse(xmlText);
    const recomputed = await this.hashService.sha256Hex(integrityPayload(pipeline));
    if (recomputed === null) return null;
    return recomputed === storedHash;
  }
}

function parseSource(sourceEl: Element): SourceRef {
  const id = requireAttr(sourceEl, 'id', 'source');
  const name = requireAttr(sourceEl, 'name', 'source');
  const expectedRowCount = requireInt(sourceEl, 'expectedRowCount', 'source');
  const expectedColumnCount = requireInt(sourceEl, 'expectedColumnCount', 'source');
  const columnsEl = requireChild(sourceEl, 'columns');
  const expectedColumns = childElements(columnsEl, 'column').map((colEl) => {
    const confidenceRaw = colEl.getAttribute('confidence');
    return {
      name: requireAttr(colEl, 'name', 'column'),
      type: requireEnum(colEl, 'type', COLUMN_TYPES, 'column'),
      label: colEl.getAttribute('label') ?? undefined,
      unit: colEl.getAttribute('unit') ?? undefined,
      decimalSeparator: colEl.getAttribute('decimalSeparator') ?? undefined,
      thousandsSeparator: colEl.getAttribute('thousandsSeparator') ?? undefined,
      localeDetected: colEl.hasAttribute('localeDetected') ? colEl.getAttribute('localeDetected') === 'true' : undefined,
      confidence: confidenceRaw !== null ? Number(confidenceRaw) : undefined,
      empty: colEl.hasAttribute('empty') ? colEl.getAttribute('empty') === 'true' : undefined
    };
  });
  return { id, name, expectedRowCount, expectedColumnCount, expectedColumns };
}

function parseStep(stepEl: Element, declaredIds: Set<string>): Step {
  const id = requireAttr(stepEl, 'id', 'step');
  const name = stepEl.getAttribute('name') ?? undefined;
  const type = requireEnum(stepEl, 'type', STEP_TYPES, `step ${id}`);

  if (type === 'derive') {
    const input = parseRef(requireAttr(stepEl, 'input', `step ${id}`), `step ${id} input`);
    assertRefResolves(input, declaredIds, `step ${id} input`);
    const mode = requireEnum(stepEl, 'mode', DERIVE_MODES, `step ${id}`);
    const targetColumnName = requireAttr(stepEl, 'targetColumn', `step ${id}`);
    const expression = requireAttr(stepEl, 'expression', `step ${id}`);
    const dropSourceColumns = (stepEl.getAttribute('dropColumns') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const quarantineOnError = requireAttr(stepEl, 'quarantineOnError', `step ${id}`) === 'true';
    const step: DeriveStep = {
      id,
      name,
      type,
      input,
      mode,
      targetColumnName,
      expression,
      dropSourceColumns,
      quarantineOnError
    };
    return step;
  }

  if (type === 'join') {
    const left = parseRef(requireAttr(stepEl, 'left', `step ${id}`), `step ${id} left`);
    const right = parseRef(requireAttr(stepEl, 'right', `step ${id}`), `step ${id} right`);
    assertRefResolves(left, declaredIds, `step ${id} left`);
    assertRefResolves(right, declaredIds, `step ${id} right`);
    const cardinality = requireEnum(stepEl, 'cardinality', CARDINALITIES, `step ${id}`);
    const joinType = requireEnum(stepEl, 'joinType', JOIN_TYPES, `step ${id}`);
    const confirmed = requireAttr(stepEl, 'confirmed', `step ${id}`) === 'true';
    const leftKeys = parseNameList(requireChild(stepEl, 'leftKeys'), 'key');
    const rightKeys = parseNameList(requireChild(stepEl, 'rightKeys'), 'key');
    const step: JoinStep = { id, name, type, left, right, leftKeys, rightKeys, cardinality, joinType, confirmed };
    return step;
  }

  if (type === 'selectColumns') {
    const input = parseRef(requireAttr(stepEl, 'input', `step ${id}`), `step ${id} input`);
    assertRefResolves(input, declaredIds, `step ${id} input`);
    const mode = requireEnum(stepEl, 'selectMode', SELECT_MODES, `step ${id}`);
    const columns = parseNameList(requireChild(stepEl, 'columns'), 'column');
    const step: SelectColumnsStep = { id, name, type, input, mode, columns };
    return step;
  }

  if (type === 'filter') {
    const input = parseRef(requireAttr(stepEl, 'input', `step ${id}`), `step ${id} input`);
    assertRefResolves(input, declaredIds, `step ${id} input`);
    const mode = requireEnum(stepEl, 'filterMode', FILTER_MODES, `step ${id}`);
    const column = requireAttr(stepEl, 'column', `step ${id}`);
    const operator = requireEnum(stepEl, 'operator', FILTER_OPERATORS, `step ${id}`);
    const compareValue = requireAttr(stepEl, 'compareValue', `step ${id}`);
    const caseSensitive = requireAttr(stepEl, 'caseSensitive', `step ${id}`) === 'true';
    const expression = requireAttr(stepEl, 'expression', `step ${id}`);
    const step: FilterStep = { id, name, type, input, mode, column, operator, compareValue, caseSensitive, expression };
    return step;
  }

  if (type === 'replace') {
    const input = parseRef(requireAttr(stepEl, 'input', `step ${id}`), `step ${id} input`);
    assertRefResolves(input, declaredIds, `step ${id} input`);
    const scope = requireEnum(stepEl, 'scope', REPLACE_SCOPES, `step ${id}`);
    const column = requireAttr(stepEl, 'column', `step ${id}`);
    const matchMode = requireEnum(stepEl, 'matchMode', REPLACE_MATCH_MODES, `step ${id}`);
    const caseSensitive = requireAttr(stepEl, 'caseSensitive', `step ${id}`) === 'true';
    const pairs = parsePairList(requireChild(stepEl, 'pairs'), `step ${id}`);
    const step: ReplaceStep = { id, name, type, input, scope, column, matchMode, caseSensitive, pairs };
    return step;
  }

  if (type === 'setTypes') {
    const input = parseRef(requireAttr(stepEl, 'input', `step ${id}`), `step ${id} input`);
    assertRefResolves(input, declaredIds, `step ${id} input`);
    const columns: ColumnTypeSpec[] = childElements(requireChild(stepEl, 'types'), 'column').map((c) => {
      const decimalSeparator = c.getAttribute('decimalSeparator');
      const thousandsSeparator = c.getAttribute('thousandsSeparator');
      const unit = c.getAttribute('unit');
      return {
        name: requireAttr(c, 'name', `step ${id} column`),
        type: requireEnum(c, 'type', COLUMN_TYPES, `step ${id} column`),
        ...(decimalSeparator ? { decimalSeparator } : {}),
        ...(thousandsSeparator !== null ? { thousandsSeparator } : {}),
        ...(unit ? { unit } : {})
      };
    });
    const step: SetTypesStep = { id, name, type, input, columns };
    return step;
  }

  if (type === 'rename') {
    const input = parseRef(requireAttr(stepEl, 'input', `step ${id}`), `step ${id} input`);
    assertRefResolves(input, declaredIds, `step ${id} input`);
    const renames = parsePairList(requireChild(stepEl, 'pairs'), `step ${id}`);
    const step: RenameStep = { id, name, type, input, renames };
    return step;
  }

  if (type === 'dedupe') {
    const input = parseRef(requireAttr(stepEl, 'input', `step ${id}`), `step ${id} input`);
    assertRefResolves(input, declaredIds, `step ${id} input`);
    const compareMode = requireEnum(stepEl, 'compareMode', DEDUPE_COMPARE_MODES, `step ${id}`);
    const keep = requireEnum(stepEl, 'keep', DEDUPE_KEEPS, `step ${id}`);
    const columns = parseNameList(requireChild(stepEl, 'columns'), 'column');
    // Optional so specs exported before the option existed still reproduce: they matched exactly.
    const ignoreCaseAndSpaces = stepEl.getAttribute('ignoreCaseAndSpaces') === 'true';
    const step: DedupeStep = { id, name, type, input, compareMode, columns, keep, ignoreCaseAndSpaces };
    return step;
  }

  // aggregate
  const input = parseRef(requireAttr(stepEl, 'input', `step ${id}`), `step ${id} input`);
  assertRefResolves(input, declaredIds, `step ${id} input`);
  const groupBy = parseNameList(requireChild(stepEl, 'groupBy'), 'column');
  const metricEls = childElements(stepEl, 'metric');
  if (!metricEls.length) throw new XmlParseError(`step ${id}: aggregate requires at least one <metric>`);
  const metrics: AggregateMetric[] = metricEls.map((metricEl) => {
    const column = requireAttr(metricEl, 'column', `step ${id} metric`);
    const aggregations = requireAttr(metricEl, 'aggregations', `step ${id} metric`)
      .split(',')
      .map((s) => s.trim()) as AggKind[];
    const ciDisplayRaw = metricEl.getAttribute('ciDisplay');
    const ciDisplay = (ciDisplayRaw ?? undefined) as CiDisplay | undefined;
    return { column, aggregations, ciDisplay };
  });
  const step: AggregateStep = { id, name, type, input, groupBy, metrics };
  return step;
}

function parseRef(value: string, context: string): StepInputRef {
  const idx = value.indexOf(':');
  if (idx === -1) throw new XmlParseError(`Malformed reference in ${context}: "${value}"`);
  const kind = value.slice(0, idx);
  const refId = value.slice(idx + 1);
  if (kind === 'source') return { kind: 'source', sourceId: refId };
  if (kind === 'step') return { kind: 'step', stepId: refId };
  throw new XmlParseError(`Unknown reference kind "${kind}" in ${context}`);
}

function assertRefResolves(ref: StepInputRef, declaredIds: Set<string>, context: string): void {
  const key = ref.kind === 'source' ? `source:${ref.sourceId}` : `step:${ref.stepId}`;
  if (!declaredIds.has(key)) {
    throw new XmlParseError(`${context} references an unknown or forward id: ${key}`);
  }
}

function parseNameList(el: Element, childTag: string): string[] {
  return childElements(el, childTag).map((c) => requireAttr(c, 'name', childTag));
}

function parsePairList(el: Element, context: string): ReplacePair[] {
  const pairs = childElements(el, 'pair').map((p) => ({
    from: requireAttr(p, 'from', `${context} pair`),
    to: requireAttr(p, 'to', `${context} pair`)
  }));
  if (!pairs.length) throw new XmlParseError(`${context}: replace requires at least one <pair>`);
  return pairs;
}

function childElements(parent: Element, tag: string): Element[] {
  return Array.from(parent.children).filter((el) => el.tagName === tag);
}

function requireChild(parent: Element, tag: string): Element {
  const child = childElements(parent, tag)[0];
  if (!child) throw new XmlParseError(`Missing required <${tag}> inside <${parent.tagName}>`);
  return child;
}

function requireAttr(el: Element, name: string, context: string): string {
  const v = el.getAttribute(name);
  if (v === null) throw new XmlParseError(`Missing required attribute "${name}" on ${context}`);
  return v;
}

function requireInt(el: Element, name: string, context: string): number {
  const raw = requireAttr(el, name, context);
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) throw new XmlParseError(`Attribute "${name}" on ${context} must be a non-negative integer, got "${raw}"`);
  return n;
}

function requireEnum<T extends string>(el: Element, name: string, allowed: readonly T[], context: string): T {
  const v = requireAttr(el, name, context);
  if (!(allowed as readonly string[]).includes(v)) {
    throw new XmlParseError(`Invalid ${name} "${v}" on ${context}; expected one of ${allowed.join(', ')}`);
  }
  return v as T;
}
