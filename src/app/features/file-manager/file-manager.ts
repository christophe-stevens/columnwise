import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { PipelineStore } from '../../data/store/pipeline-store';
import { FileLoaderService } from '../../data/parsing/file-loader.service';
import { TypeInferenceService } from '../../data/parsing/type-inference.service';
import { XlsxLoaderService } from '../../data/parsing/xlsx-loader.service';
import { DtaLoaderService } from '../../data/parsing/dta-loader.service';
import { XptLoaderService } from '../../data/parsing/xpt-loader.service';
import { SavLoaderService } from '../../data/parsing/sav-loader.service';
import { RdsLoaderService } from '../../data/parsing/rds-loader.service';
import { DatasetCandidate } from '../../data/parsing/dataset-candidate';
import { PendingTemplateService } from '../../core/pending-template.service';
import { TEMPLATE_BANNER_TEXT } from '../../data/models/template.model';
import { AnalyticsService } from '../../core/analytics.service';
import { Source } from '../../data/models/source.model';
import { IncomingFilesService, fetchExampleFiles } from '../../core/incoming-files.service';
import { EntryContextService } from '../../core/entry-context.service';
import { exampleFilesForTask } from '../../core/entry-context';
import { AutoTypeService } from '../../core/auto-type.service';
import { WorkspaceViewService } from '../../core/workspace-view.service';
import { SourceTypingService } from '../../core/source-typing.service';
import { LoadSummary, summariseLoad } from '../../data/parsing/set-aside';
import { downloadTextFile, slugify, tableToCsv } from '../../data/util/export-helpers';

/** Shown whenever a loader reports more than one table inside a single file — an xlsx
 *  workbook with several sheets today, future multi-dataset formats (xlsx multi-table-per-
 *  sheet, R .RData/.rds) tomorrow — so this one picker UI serves all of them. */
interface PendingCandidates {
  fileName: string;
  candidates: DatasetCandidate[];
  selected: Set<string>;
}

const XLSX_EXTENSIONS = new Set(['.xlsx', '.xls', '.xlsm']);
const DTA_EXTENSIONS = new Set(['.dta']);
const XPT_EXTENSIONS = new Set(['.xpt']);
const SAV_EXTENSIONS = new Set(['.sav', '.zsav']);
const RDS_EXTENSIONS = new Set(['.rds', '.rdata', '.rda']);

@Component({
  selector: 'app-file-manager',
  templateUrl: './file-manager.html',
  styleUrl: './file-manager.css'
})
export class FileManager {
  protected readonly store = inject(PipelineStore);
  private readonly fileLoader = inject(FileLoaderService);
  private readonly xlsxLoader = inject(XlsxLoaderService);
  private readonly dtaLoader = inject(DtaLoaderService);
  private readonly xptLoader = inject(XptLoaderService);
  private readonly savLoader = inject(SavLoaderService);
  private readonly rdsLoader = inject(RdsLoaderService);
  protected readonly typeInference = inject(TypeInferenceService);
  protected readonly pendingTemplate = inject(PendingTemplateService);
  protected readonly templateBannerText = TEMPLATE_BANNER_TEXT;
  private readonly analytics = inject(AnalyticsService);

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly dragOver = signal(false);
  protected readonly maxVisibleChips = 6;
  protected readonly pendingCandidates = signal<PendingCandidates | null>(null);
  private readonly incoming = inject(IncomingFilesService);
  private readonly entry = inject(EntryContextService).params;
  protected readonly autoType = inject(AutoTypeService);
  protected readonly view = inject(WorkspaceViewService);
  protected readonly typing = inject(SourceTypingService);
  /** Sources whose set-aside rows are being reviewed. */
  protected readonly reviewing = signal<ReadonlySet<string>>(new Set());
  private readonly reportedSetAside = new Set<string>();

  /** The load summary, shown in the data management workflow (detection on) or whenever a
   *  source has rows set aside. */
  protected readonly summaries = computed(() => {
    const map = new Map<string, LoadSummary>();
    for (const source of this.store.sources()) {
      if (this.autoType.enabled() || source.quarantine?.rows.length) map.set(source.id, summariseLoad(source, this.typeInference));
    }
    return map;
  });

  constructor() {
    // quarantine_shown: once per source, the first time its summary shows set-aside rows.
    effect(() => {
      for (const [id, summary] of this.summaries()) {
        if (summary.setAside && !this.reportedSetAside.has(id)) {
          this.reportedSetAside.add(id);
          untracked(() => this.analytics.trackEvent('quarantine_shown', { rows: summary.setAside }));
        }
      }
    });

    // Files dropped on a landing page, or a task's example files: same path as a manual drop.
    effect(() => {
      const pending = this.incoming.pending();
      if (!pending) return;
      untracked(() => {
        this.incoming.clear();
        void this.onFilesSelected(pending.files, pending.example ? 'example' : 'user');
      });
    });
  }

  protected async onFilesSelected(fileList: FileList | File[] | null, origin: 'user' | 'example' = 'user'): Promise<void> {
    if (!fileList || !fileList.length) return;
    this.busy.set(true);
    this.error.set(null);
    const sourcesBefore = this.store.sources().length;
    const formats = new Set<string>();

    for (const file of Array.from(fileList)) {
      const name = file.name || '';
      const ext = name.slice(name.lastIndexOf('.')).toLowerCase();
      // The extension only ("sav"), never the name, for the file_loaded event.
      if (/^.[a-z0-9]{1,6}$/.test(ext)) formats.add(ext.slice(1));

      if (XLSX_EXTENSIONS.has(ext)) {
        const result = await this.xlsxLoader.readWorkbook(file, this.buildOptions());
        if (!result.ok) {
          this.error.set(result.error);
          continue;
        }
        this.handleMultiCandidateResult(name, result.candidates);
        continue;
      }

      if (RDS_EXTENSIONS.has(ext)) {
        const result = await this.rdsLoader.load(file, this.buildOptions());
        if (!result.ok) {
          this.error.set(result.error);
          continue;
        }
        this.handleMultiCandidateResult(name, result.candidates);
        continue;
      }

      if (DTA_EXTENSIONS.has(ext)) {
        const result = await this.dtaLoader.load(file, this.buildOptions());
        if (!result.ok) {
          this.error.set(result.error);
          continue;
        }
        this.store.addSource(result.source);
        continue;
      }

      if (XPT_EXTENSIONS.has(ext)) {
        const result = await this.xptLoader.load(file, this.buildOptions());
        if (!result.ok) {
          this.error.set(result.error);
          continue;
        }
        this.store.addSource(result.source);
        continue;
      }

      if (SAV_EXTENSIONS.has(ext)) {
        const result = await this.savLoader.load(file, this.buildOptions());
        if (!result.ok) {
          this.error.set(result.error);
          continue;
        }
        this.store.addSource(result.source);
        continue;
      }

      const result = await this.fileLoader.load(file, this.buildOptions());
      if (!result.ok) {
        this.error.set(result.error);
        continue;
      }
      this.store.addSource(result.source);
    }

    this.busy.set(false);
    // A multi-table file waiting in the picker counts too: the file itself was read fine.
    if (this.store.sources().length > sourcesBefore || this.pendingCandidates()) {
      this.analytics.trackEvent(origin === 'example' ? 'example_data_used' : 'file_loaded', { format: [...formats].join('-') || 'unknown' });
    }
  }

  /** A file with a single candidate (the common case) is added straight away; one with
   *  several (an xlsx workbook with multiple sheets, an R file with multiple tables) opens
   *  the picker so the user chooses which ones to add. */
  private handleMultiCandidateResult(fileName: string, candidates: DatasetCandidate[]): void {
    if (candidates.length === 1) {
      this.store.addSource(candidates[0].buildSource());
    } else {
      this.pendingCandidates.set({
        fileName,
        candidates,
        selected: new Set(candidates.map((c) => c.name))
      });
    }
  }

  protected onInputChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    void this.onFilesSelected(input.files);
    input.value = '';
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragOver.set(false);
    void this.onFilesSelected(event.dataTransfer?.files ?? null);
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragOver.set(true);
  }

  protected onDragLeave(): void {
    this.dragOver.set(false);
  }

  private buildOptions() {
    return { autoType: this.autoType.enabled() };
  }

  protected toggleReview(sourceId: string): void {
    const next = new Set(this.reviewing());
    if (next.has(sourceId)) next.delete(sourceId);
    else {
      next.add(sourceId);
      this.analytics.trackEvent('quarantine_reviewed');
    }
    this.reviewing.set(next);
  }

  protected removeSource(sourceId: string): void {
    this.store.removeSource(sourceId);
  }

  protected downloadQuarantine(source: Source): void {
    if (!source.quarantine?.rows.length) return;
    downloadTextFile(`${slugify(source.name)}-quarantine.csv`, tableToCsv(source.quarantine), 'text/csv');
  }

  /** "Try with example data": the fabricated example files matching the task this visit
   *  came in for (see exampleFilesForTask), through the same path as a real drop. */
  protected async loadExample(): Promise<void> {
    this.error.set(null);
    try {
      await this.onFilesSelected(await fetchExampleFiles(exampleFilesForTask(this.entry.task)), 'example');
    } catch {
      this.error.set('Could not load the example data. Check your connection and try again.');
    }
  }

  protected toggleCandidateSelection(candidateName: string, checked: boolean): void {
    this.pendingCandidates.update((pc) => {
      if (!pc) return pc;
      const selected = new Set(pc.selected);
      if (checked) selected.add(candidateName);
      else selected.delete(candidateName);
      return { ...pc, selected };
    });
  }

  protected addSelectedCandidates(): void {
    const pc = this.pendingCandidates();
    if (!pc) return;
    this.error.set(null);
    for (const candidate of pc.candidates) {
      if (!pc.selected.has(candidate.name)) continue;
      this.store.addSource(candidate.buildSource());
    }
    this.pendingCandidates.set(null);
  }

  protected cancelCandidates(): void {
    this.pendingCandidates.set(null);
  }
}
