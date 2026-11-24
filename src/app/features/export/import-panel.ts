import { Component, computed, effect, inject, signal } from '@angular/core';
import { PipelineStore } from '../../data/store/pipeline-store';
import { XmlParserService } from '../../data/xml/xml-parser.service';
import { FileLoaderService } from '../../data/parsing/file-loader.service';
import { Pipeline } from '../../data/models/pipeline.model';
import { Source, SourceRef } from '../../data/models/source.model';
import { reattachSource } from '../../data/parsing/reattach-source';
import { XlsxLoaderService } from '../../data/parsing/xlsx-loader.service';
import { DtaLoaderService } from '../../data/parsing/dta-loader.service';
import { XptLoaderService } from '../../data/parsing/xpt-loader.service';
import { SavLoaderService } from '../../data/parsing/sav-loader.service';
import { RdsLoaderService } from '../../data/parsing/rds-loader.service';
import { DatasetCandidate } from '../../data/parsing/dataset-candidate';
import { LicenseService, isLicenseUsable } from '../license/license.service';
import { PipelineHandoffService } from './pipeline-handoff.service';

const XLSX_EXTENSIONS = new Set(['.xlsx', '.xls', '.xlsm']);
const DTA_EXTENSIONS = new Set(['.dta']);
const XPT_EXTENSIONS = new Set(['.xpt']);
const SAV_EXTENSIONS = new Set(['.sav', '.zsav']);
const RDS_EXTENSIONS = new Set(['.rds', '.rdata', '.rda']);

type ReattachStatus = 'missing' | 'mismatch' | 'ok';

@Component({
  selector: 'app-import-panel',
  templateUrl: './import-panel.html',
  styleUrl: './import-panel.css'
})
export class ImportPanel {
  private readonly store = inject(PipelineStore);
  private readonly parser = inject(XmlParserService);
  private readonly fileLoader = inject(FileLoaderService);
  private readonly xlsxLoader = inject(XlsxLoaderService);
  private readonly dtaLoader = inject(DtaLoaderService);
  private readonly xptLoader = inject(XptLoaderService);
  private readonly savLoader = inject(SavLoaderService);
  private readonly rdsLoader = inject(RdsLoaderService);
  protected readonly license = inject(LicenseService);
  private readonly handoff = inject(PipelineHandoffService);

  protected readonly error = signal<string | null>(null);
  protected readonly checkingLicense = signal(false);
  protected readonly pendingPipeline = signal<Pipeline | null>(null);
  protected readonly reattachedSources = signal<Map<string, Source>>(new Map());

  constructor() {
    // A saved-pipeline "Load" click (SavedPipelinesPanel) lands here the same way an
    // uploaded XML spec does — same reattach UI, same license gate on the actual re-run.
    effect(() => {
      const incoming = this.handoff.incoming();
      if (!incoming) return;
      this.pendingPipeline.set(incoming);
      this.reattachedSources.set(new Map());
      this.error.set(null);
      this.handoff.clear();
    });
  }

  protected readonly reattachStatus = computed<Map<string, ReattachStatus>>(() => {
    const pipeline = this.pendingPipeline();
    const map = new Map<string, ReattachStatus>();
    if (!pipeline) return map;
    for (const ref of pipeline.sources) {
      map.set(ref.id, this.statusFor(ref));
    }
    return map;
  });

  protected readonly allReattached = computed(() => {
    const pipeline = this.pendingPipeline();
    if (!pipeline || !pipeline.sources.length) return false;
    return pipeline.sources.every((s) => this.reattachStatus().get(s.id) === 'ok');
  });

  private statusFor(ref: SourceRef): ReattachStatus {
    const attached = this.reattachedSources().get(ref.id);
    if (!attached) return 'missing';
    const rowsMatch = attached.table.rows.length === ref.expectedRowCount;
    const colsMatch = attached.table.columns.length === ref.expectedColumnCount;
    const namesMatch = attached.table.columns.every((c, i) => c.name === ref.expectedColumns[i]?.name);
    return rowsMatch && colsMatch && namesMatch ? 'ok' : 'mismatch';
  }

  protected async onSpecSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    this.error.set(null);
    try {
      const text = await file.text();
      this.pendingPipeline.set(this.parser.parse(text));
      this.reattachedSources.set(new Map());
    } catch (e) {
      this.error.set((e as Error).message);
      this.pendingPipeline.set(null);
    }
  }

  protected async onSourceFileSelected(sourceRef: SourceRef, event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    const name = file.name || '';
    const ext = name.slice(name.lastIndexOf('.')).toLowerCase();

    if (XLSX_EXTENSIONS.has(ext)) {
      const result = await this.xlsxLoader.readWorkbook(file);
      if (!result.ok) {
        this.error.set(result.error);
        return;
      }
      this.attachBestMatch(sourceRef, result.candidates);
      return;
    }

    if (RDS_EXTENSIONS.has(ext)) {
      const result = await this.rdsLoader.load(file);
      if (!result.ok) {
        this.error.set(result.error);
        return;
      }
      this.attachBestMatch(sourceRef, result.candidates);
      return;
    }

    if (DTA_EXTENSIONS.has(ext)) {
      const result = await this.dtaLoader.load(file);
      if (!result.ok) {
        this.error.set(result.error);
        return;
      }
      this.attach(sourceRef, result.source);
      return;
    }

    if (XPT_EXTENSIONS.has(ext)) {
      const result = await this.xptLoader.load(file);
      if (!result.ok) {
        this.error.set(result.error);
        return;
      }
      this.attach(sourceRef, result.source);
      return;
    }

    if (SAV_EXTENSIONS.has(ext)) {
      const result = await this.savLoader.load(file);
      if (!result.ok) {
        this.error.set(result.error);
        return;
      }
      this.attach(sourceRef, result.source);
      return;
    }

    const result = await this.fileLoader.load(file);
    if (!result.ok) {
      this.error.set(result.error);
      return;
    }
    this.attach(sourceRef, result.source);
  }

  private attach(sourceRef: SourceRef, source: Source): void {
    const attached = reattachSource(source, sourceRef);
    this.reattachedSources.update((map) => {
      const copy = new Map(map);
      copy.set(sourceRef.id, attached);
      return copy;
    });
  }

  /** Reattachment already knows the expected shape (unlike a fresh load) — pick whichever
   *  candidate's columns match it; if none match (or there's only one), fall back to the
   *  first and let the existing status check report a mismatch honestly. Used for any
   *  format that can hold more than one table in a single file (xlsx sheets, R's multiple
   *  objects). */
  private attachBestMatch(sourceRef: SourceRef, candidates: DatasetCandidate[]): void {
    const built = candidates.map((c) => c.buildSource());
    const bestMatch = built.find((source) => sheetMatchesExpectedColumns(source.table.columns, sourceRef)) ?? built[0];
    this.attach(sourceRef, bestMatch);
  }

  /**
   * Re-running an imported spec is the one paid action in Columnwise — everything above
   * this method (parsing the spec, reattaching sources, the status badges) stays free. This
   * is a UI-level gate on that one action, not a security boundary — see LicenseService.
   */
  protected async runImportedPipeline(): Promise<void> {
    const pipeline = this.pendingPipeline();
    if (!pipeline || !this.allReattached()) return;

    this.checkingLicense.set(true);
    const verdict = await this.license.checkNow();
    this.checkingLicense.set(false);
    if (!isLicenseUsable(verdict)) {
      this.error.set('A valid license is required to reproduce an imported pipeline. See the license panel below to enter one.');
      return;
    }

    const sources = pipeline.sources.map((ref) => this.reattachedSources().get(ref.id)!);
    this.store.replaceAll(sources, pipeline.steps, pipeline.meta);
    this.pendingPipeline.set(null);
    this.reattachedSources.set(new Map());
  }

  protected cancel(): void {
    this.pendingPipeline.set(null);
    this.reattachedSources.set(new Map());
    this.error.set(null);
  }
}

function sheetMatchesExpectedColumns(columns: { name: string }[], ref: SourceRef): boolean {
  if (columns.length !== ref.expectedColumns.length) return false;
  return columns.every((c, i) => c.name === ref.expectedColumns[i]?.name);
}
