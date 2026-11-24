import { Component, inject, signal } from '@angular/core';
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

/** Fabricated, non-real data shipped as static assets (public/sample-data/) so someone can
 *  try a merge/derive/aggregate without hunting down their own file first. */
export type SampleFileName = 'patients' | 'visits';
const SAMPLE_FILES: readonly SampleFileName[] = ['patients', 'visits'];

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
  protected readonly sampleFiles = SAMPLE_FILES;

  protected async onFilesSelected(fileList: FileList | null): Promise<void> {
    if (!fileList || !fileList.length) return;
    this.busy.set(true);
    this.error.set(null);

    for (const file of Array.from(fileList)) {
      const name = file.name || '';
      const ext = name.slice(name.lastIndexOf('.')).toLowerCase();

      if (XLSX_EXTENSIONS.has(ext)) {
        const result = await this.xlsxLoader.readWorkbook(file);
        if (!result.ok) {
          this.error.set(result.error);
          continue;
        }
        this.handleMultiCandidateResult(name, result.candidates);
        continue;
      }

      if (RDS_EXTENSIONS.has(ext)) {
        const result = await this.rdsLoader.load(file);
        if (!result.ok) {
          this.error.set(result.error);
          continue;
        }
        this.handleMultiCandidateResult(name, result.candidates);
        continue;
      }

      if (DTA_EXTENSIONS.has(ext)) {
        const result = await this.dtaLoader.load(file);
        if (!result.ok) {
          this.error.set(result.error);
          continue;
        }
        this.store.addSource(result.source);
        continue;
      }

      if (XPT_EXTENSIONS.has(ext)) {
        const result = await this.xptLoader.load(file);
        if (!result.ok) {
          this.error.set(result.error);
          continue;
        }
        this.store.addSource(result.source);
        continue;
      }

      if (SAV_EXTENSIONS.has(ext)) {
        const result = await this.savLoader.load(file);
        if (!result.ok) {
          this.error.set(result.error);
          continue;
        }
        this.store.addSource(result.source);
        continue;
      }

      const result = await this.fileLoader.load(file);
      if (!result.ok) {
        this.error.set(result.error);
        continue;
      }
      this.store.addSource(result.source);
    }

    this.busy.set(false);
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

  protected removeSource(sourceId: string): void {
    this.store.removeSource(sourceId);
  }

  protected downloadQuarantine(source: Source): void {
    if (!source.quarantine?.rows.length) return;
    downloadTextFile(`${slugify(source.name)}-quarantine.csv`, tableToCsv(source.quarantine), 'text/csv');
  }

  /** Loads a fabricated sample CSV through the exact same path a real upload takes (so it's
   *  typed/quarantined identically) — fetched as a relative URL so it resolves correctly
   *  wherever this build is actually deployed, same as index.html's own favicon reference. */
  protected async loadSample(name: SampleFileName): Promise<void> {
    this.error.set(null);
    this.busy.set(true);
    try {
      const response = await fetch(`sample-data/${name}.csv`);
      if (!response.ok) throw new Error('fetch failed');
      const blob = await response.blob();
      const file = new File([blob], `${name}.csv`, { type: 'text/csv' });
      const result = await this.fileLoader.load(file);
      if (!result.ok) {
        this.error.set(result.error);
        return;
      }
      this.store.addSource(result.source);
      this.analytics.trackEvent('sample_data_loaded', { file: name });
    } catch {
      this.error.set(`Could not load the sample file "${name}.csv".`);
    } finally {
      this.busy.set(false);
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
