import { Component, inject, signal } from '@angular/core';
import { PipelineStore } from '../../data/store/pipeline-store';
import { FileLoaderService } from '../../data/parsing/file-loader.service';
import { TypeInferenceService } from '../../data/parsing/type-inference.service';
import { XlsxLoaderService, XlsxSheetOption } from '../../data/parsing/xlsx-loader.service';
import { DtaLoaderService } from '../../data/parsing/dta-loader.service';
import { PendingTemplateService } from '../../core/pending-template.service';
import { TEMPLATE_BANNER_TEXT } from '../../data/models/template.model';
import { AnalyticsService } from '../../core/analytics.service';

interface PendingWorkbook {
  fileName: string;
  sheets: XlsxSheetOption[];
  selected: Set<string>;
}

const XLSX_EXTENSIONS = new Set(['.xlsx', '.xls']);
const DTA_EXTENSIONS = new Set(['.dta']);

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
  protected readonly typeInference = inject(TypeInferenceService);
  protected readonly pendingTemplate = inject(PendingTemplateService);
  protected readonly templateBannerText = TEMPLATE_BANNER_TEXT;
  private readonly analytics = inject(AnalyticsService);

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly dragOver = signal(false);
  protected readonly maxVisibleChips = 6;
  protected readonly pendingWorkbook = signal<PendingWorkbook | null>(null);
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
        if (result.sheets.length === 1) {
          this.store.addSource(result.sheets[0].buildSource());
        } else {
          this.pendingWorkbook.set({
            fileName: name,
            sheets: result.sheets,
            selected: new Set(result.sheets.map((s) => s.name))
          });
        }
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

      const result = await this.fileLoader.load(file);
      if (!result.ok) {
        this.error.set(result.error);
        continue;
      }
      this.store.addSource(result.source);
    }

    this.busy.set(false);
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

  protected toggleSheetSelection(sheetName: string, checked: boolean): void {
    this.pendingWorkbook.update((pw) => {
      if (!pw) return pw;
      const selected = new Set(pw.selected);
      if (checked) selected.add(sheetName);
      else selected.delete(sheetName);
      return { ...pw, selected };
    });
  }

  protected addSelectedSheets(): void {
    const pw = this.pendingWorkbook();
    if (!pw) return;
    this.error.set(null);
    for (const sheet of pw.sheets) {
      if (!pw.selected.has(sheet.name)) continue;
      this.store.addSource(sheet.buildSource());
    }
    this.pendingWorkbook.set(null);
  }

  protected cancelWorkbook(): void {
    this.pendingWorkbook.set(null);
  }
}
