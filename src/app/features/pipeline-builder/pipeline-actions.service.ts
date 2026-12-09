import { Injectable, computed, inject, signal } from '@angular/core';
import { PipelineStore } from '../../data/store/pipeline-store';
import {
  AggregateStep,
  Cardinality,
  DedupeStep,
  DeriveStep,
  FilterStep,
  JoinStep,
  RenameStep,
  SetTypesStep,
  ReplaceStep,
  SelectColumnsStep,
  Step
} from '../../data/models/step.model';
import { defaultInputRef, listAvailableInputs, refEquals, resolveTable } from '../../data/engine/resolve-input';
import { generateId } from '../../data/util/id';
import { harmonisedRenames } from '../../data/engine/rename.service';
import { guessIdColumn } from '../../data/util/column-kind';
import { TemplateKind } from '../../data/models/template.model';
import { LicenseService, isLicenseUsable, FREE_PIPELINE_STEP_LIMIT } from '../license/license.service';
import { OfferService } from '../license/offer.service';
import { AnalyticsService } from '../../core/analytics.service';

/** The toolbar's actions, in the user's words. Each adds one numbered pipeline step. */
export type PipelineAction = 'filter' | 'rename' | 'recode' | 'dedupe' | 'merge' | 'split' | 'derive' | 'columns' | 'summarise' | 'types';

/**
 * Adding steps, shared by the Pipeline panel's toolbar, its one-click templates and the
 * ?task= entry templates. Enforces the free step limit (opening the licence offer instead of
 * silently doing nothing) and sends action_applied / steps_3_reached.
 */
@Injectable({ providedIn: 'root' })
export class PipelineActionsService {
  private readonly store = inject(PipelineStore);
  private readonly license = inject(LicenseService);
  private readonly offer = inject(OfferService);
  private readonly analytics = inject(AnalyticsService);

  /** Message for an action that can't run yet (e.g. Merge with a single file). */
  readonly notice = signal<string | null>(null);
  private steps3Sent = false;

  readonly licensed = computed(() => isLicenseUsable(this.license.status()));
  readonly atFreeStepLimit = computed(() => !this.licensed() && this.store.steps().length >= FREE_PIPELINE_STEP_LIMIT);

  apply(action: PipelineAction): Step | null {
    this.notice.set(null);
    if (!this.store.sources().length) {
      this.notice.set('Add a file first.');
      return null;
    }
    if (this.atFreeStepLimit()) {
      this.offer.open('limit');
      return null;
    }
    const step = this.build(action);
    if (!step) return null;
    this.store.addStep(step);
    this.store.selectedStepId.set(step.id);
    this.analytics.trackEvent('action_applied', { action });
    if (this.store.steps().length >= 3 && !this.steps3Sent) {
      this.steps3Sent = true;
      this.analytics.trackEvent('steps_3_reached');
    }
    return step;
  }

  /** Materialises an entry/one-click template into its step. */
  applyTemplate(kind: TemplateKind): Step | null {
    switch (kind) {
      case 'merge':
        return this.apply('merge');
      case 'key-check':
        return this.withPatch(this.apply('merge'), { cardinality: 'one-to-one' as Cardinality });
      case 'split':
        return this.apply('split');
      case 'aggregate':
        return this.apply('summarise');
      case 'dedupe':
        return this.apply('dedupe');
      case 'dedupe-by-id': {
        const step = this.apply('dedupe');
        const input = step ? this.inputTable(step) : null;
        const id = input ? guessIdColumn(input) : null;
        return id ? this.withPatch(step, { compareMode: 'onlyThese', columns: [id] }) : step;
      }
      case 'harmonise-names': {
        const step = this.apply('rename');
        const input = step ? this.inputTable(step) : null;
        return input ? this.withPatch(step, { renames: harmonisedRenames(input.columns.map((c) => c.name)) }) : step;
      }
    }
  }

  private withPatch(step: Step | null, patch: Record<string, unknown>): Step | null {
    if (!step) return null;
    this.store.updateStep(step.id, patch as Partial<Step>);
    return this.store.steps().find((s) => s.id === step.id) ?? null;
  }

  private inputTable(step: Step) {
    return 'input' in step ? resolveTable(step.input, this.store.sources(), this.store.runResult()) : null;
  }

  private build(action: PipelineAction): Step | null {
    const sources = this.store.sources();
    const steps = this.store.steps();
    const input = defaultInputRef(sources, steps);
    if (!input) return null;
    const id = generateId();

    switch (action) {
      case 'filter':
        return { id, type: 'filter', input, mode: 'column', column: '', operator: 'eq', compareValue: '', caseSensitive: true, expression: '' } satisfies FilterStep;
      case 'rename':
        return { id, type: 'rename', input, renames: [{ from: '', to: '' }] } satisfies RenameStep;
      case 'types':
        return { id, type: 'setTypes', input, columns: [] } satisfies SetTypesStep;
      case 'recode':
        return { id, type: 'replace', input, scope: 'oneColumn', column: '', matchMode: 'wholeCell', caseSensitive: true, pairs: [{ from: '', to: '' }] } satisfies ReplaceStep;
      case 'dedupe':
        // Exact duplicates compared on the values as they are in the file: useful the moment
        // it's added; choosing ID columns is the refinement.
        return { id, type: 'dedupe', input, compareMode: 'allColumns', columns: [], keep: 'first', ignoreCaseAndSpaces: false } satisfies DedupeStep;
      case 'merge': {
        const right = listAvailableInputs(sources, steps, null).find((opt) => !refEquals(opt.ref, input));
        if (!right) {
          this.notice.set('Merging needs a second file: add it under Files, then click Merge again.');
          return null;
        }
        return { id, type: 'join', left: input, right: right.ref, leftKeys: [], rightKeys: [], cardinality: 'one-to-many', joinType: 'left', confirmed: false } satisfies JoinStep;
      }
      case 'split':
        return { id, type: 'derive', input, mode: 'newColumn', targetColumnName: 'part_1', expression: '', dropSourceColumns: [], quarantineOnError: true } satisfies DeriveStep;
      case 'derive':
        return { id, type: 'derive', input, mode: 'newColumn', targetColumnName: 'new_column', expression: '', dropSourceColumns: [], quarantineOnError: true } satisfies DeriveStep;
      case 'columns':
        return { id, type: 'selectColumns', input, mode: 'drop', columns: [] } satisfies SelectColumnsStep;
      case 'summarise':
        return { id, type: 'aggregate', input, groupBy: [], metrics: [] } satisfies AggregateStep;
    }
  }
}
