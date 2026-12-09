import { Component, computed, effect, inject, signal } from '@angular/core';
import { PipelineStore } from '../../data/store/pipeline-store';
import { PendingTemplateService } from '../../core/pending-template.service';
import { TemplateKind, shouldMaterializeTemplate } from '../../data/models/template.model';
import { StepListItem } from './step-list-item';
import { PipelineAction, PipelineActionsService } from './pipeline-actions.service';
import { OfferService } from '../license/offer.service';
import { SavedPipelinesService } from '../../data/store/saved-pipelines.service';
import { XmlSerializerService } from '../../data/xml/xml-serializer.service';
import { downloadTextFile, slugify } from '../../data/util/export-helpers';
import { AnalyticsService } from '../../core/analytics.service';
import { LoadPipelineService } from './load-pipeline.service';
import { WorkspaceViewService } from '../../core/workspace-view.service';
import { FREE_PIPELINE_STEP_LIMIT } from '../license/license.service';

interface ActionButton {
  action: PipelineAction;
  label: string;
  /** Tooltip: what the step does, in one line. */
  hint: string;
}

/** Every action, visible at once, named for what it does. */
const ACTIONS: readonly ActionButton[] = [
  { action: 'filter', label: 'Filter rows', hint: 'Keep only the rows that match a condition, e.g. age over 18.' },
  { action: 'columns', label: 'Select or drop columns', hint: 'Keep the columns you need, or remove the ones you don’t.' },
  { action: 'types', label: 'Set column types', hint: 'Guess or choose number / date / text per column; rows that don’t fit are set aside to review.' },
  { action: 'rename', label: 'Rename columns', hint: 'Give columns new names, or harmonise all names in one click.' },
  { action: 'recode', label: 'Recode values', hint: 'Replace values in a column, e.g. “M” → “Male”.' },
  { action: 'dedupe', label: 'Remove duplicate rows', hint: 'Remove repeated rows, comparing all columns or just an ID.' },
  { action: 'merge', label: 'Merge files', hint: 'Join two files on a shared ID column.' },
  { action: 'split', label: 'Split a column', hint: 'Split one column into parts, e.g. a full name into first and last.' },
  { action: 'derive', label: 'Add a calculated column', hint: 'Create a column from a formula, e.g. BMI from weight and height.' },
  { action: 'summarise', label: 'Summarise by group', hint: 'Counts, totals, averages per group, e.g. per region.' }
];

interface TemplateButton {
  label: string;
  run: () => void;
}

/**
 * The Pipeline panel: always beside the data. Every action adds a numbered step in plain
 * words; the panel also holds the licensed pipeline actions (save, download, load).
 */
@Component({
  selector: 'app-pipeline-builder',
  imports: [StepListItem],
  templateUrl: './pipeline-builder.html',
  styleUrl: './pipeline-builder.css'
})
export class PipelineBuilder {
  protected readonly store = inject(PipelineStore);
  protected readonly actions = inject(PipelineActionsService);
  private readonly pendingTemplate = inject(PendingTemplateService);
  private readonly offer = inject(OfferService);
  private readonly saved = inject(SavedPipelinesService);
  private readonly serializer = inject(XmlSerializerService);
  private readonly analytics = inject(AnalyticsService);
  private readonly loadPipeline = inject(LoadPipelineService);
  private readonly view = inject(WorkspaceViewService);

  protected readonly allActions = ACTIONS;
  protected readonly freeLimit = FREE_PIPELINE_STEP_LIMIT;
  protected readonly status = signal<string | null>(null);
  protected readonly busy = signal(false);

  protected readonly templates: readonly TemplateButton[] = [
    { label: 'Deduplicate by ID', run: () => this.runTemplate('dedupe-by-id') },
    { label: 'Harmonise column names', run: () => this.runTemplate('harmonise-names') },
    { label: 'SPSS, Stata or R to CSV with labels', run: () => this.view.focusDownload() },
    { label: 'Generate codebook', run: () => this.view.showCodebook() },
    { label: 'Merge two files by ID', run: () => this.runTemplate('merge') }
  ];

  protected readonly stepCount = computed(() => this.store.steps().length);

  constructor() {
    // A ?task= / ?template= entry becomes a real step as soon as there's data for it, and
    // never over a pipeline the user has already started.
    effect(() => {
      const kind = this.pendingTemplate.pending();
      if (!shouldMaterializeTemplate(kind, this.store.steps().length, this.store.sources().length)) return;
      this.pendingTemplate.clear();
      this.actions.applyTemplate(kind);
    });
  }

  protected add(action: PipelineAction): void {
    this.status.set(null);
    this.actions.apply(action);
  }

  private runTemplate(kind: TemplateKind): void {
    this.status.set(null);
    this.actions.applyTemplate(kind);
  }

  protected renamePipeline(rawName: string): void {
    const name = rawName.trim() || 'Untitled pipeline';
    this.store.pipelineMeta.update((meta) => ({ ...meta, name }));
  }

  protected openOffer(): void {
    this.offer.open('limit');
  }

  protected async savePipeline(): Promise<void> {
    this.analytics.trackEvent('recipe_saved_attempt', { action: 'save', steps: this.stepCount() });
    if (!this.actions.licensed()) {
      this.offer.open('save');
      return;
    }
    this.busy.set(true);
    try {
      await this.saved.save(this.store.toPipeline());
      this.analytics.trackEvent('recipe_saved');
      this.status.set('Pipeline saved in this browser. Use “Load a pipeline” to rerun it on a new file.');
    } catch (e) {
      this.status.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }

  protected async downloadPipeline(): Promise<void> {
    this.analytics.trackEvent('recipe_saved_attempt', { action: 'download', steps: this.stepCount() });
    if (!this.actions.licensed()) {
      this.offer.open('download');
      return;
    }
    this.busy.set(true);
    try {
      const pipeline = this.store.toPipeline();
      downloadTextFile(`${slugify(pipeline.meta.name)}.pipeline.xml`, await this.serializer.serialize(pipeline), 'application/xml');
      this.analytics.trackEvent('recipe_downloaded');
    } catch (e) {
      this.status.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }

  protected openLoad(): void {
    if (!this.actions.licensed()) {
      this.offer.open('load');
      return;
    }
    this.loadPipeline.open();
  }
}
