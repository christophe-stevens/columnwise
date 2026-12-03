import { Component, effect, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { PipelineStore } from '../../data/store/pipeline-store';
import { FileManager } from '../../features/file-manager/file-manager';
import { PipelineBuilder } from '../../features/pipeline-builder/pipeline-builder';
import { ExportPanel } from '../../features/export/export-panel';
import { LicenseBadge } from '../../features/license/license-badge';
import { DataPreview } from '../../features/data-preview/data-preview';
import { PipelineOffer } from '../../features/license/pipeline-offer/pipeline-offer';
import { LoadPipelineDialog } from '../../features/pipeline-builder/load-pipeline-dialog/load-pipeline-dialog';
import { PendingTemplateService } from '../pending-template.service';
import { parseTemplateParam } from '../../data/models/template.model';
import { OfflineStatusService } from '../offline-status.service';
import { InstallPromptService } from '../install-prompt.service';
import { AnalyticsService } from '../analytics.service';
import { ConsentService } from '../consent.service';
import { EntryContextService } from '../entry-context.service';
import { exampleFilesForTask, templateForTask } from '../entry-context';
import { takeHandedOffFiles } from '../file-handoff';
import { IncomingFilesService, fetchExampleFiles } from '../incoming-files.service';
import { GuidedTour } from '../../features/tour/guided-tour';
import { TourService } from '../../features/tour/tour.service';

@Component({
  selector: 'app-shell',
  imports: [FileManager, PipelineBuilder, ExportPanel, LicenseBadge, DataPreview, PipelineOffer, LoadPipelineDialog, GuidedTour],
  templateUrl: './shell.html',
  styleUrl: './shell.css'
})
export class Shell {
  protected readonly store = inject(PipelineStore);
  private readonly pendingTemplate = inject(PendingTemplateService);
  private readonly offlineStatus = inject(OfflineStatusService);
  private readonly installPrompt = inject(InstallPromptService);
  private readonly consent = inject(ConsentService);
  private readonly entry = inject(EntryContextService).params;
  private readonly incoming = inject(IncomingFilesService);
  protected readonly tour = inject(TourService);
  /** Set on a first visit: start the tour as soon as there's data on screen. */
  private readonly tourPending = signal(false);

  protected readonly offline = this.offlineStatus.offline;
  protected readonly installAvailable = this.installPrompt.available;

  constructor() {
    // Snapshot only: ?task= / ?template= are entry-point hints from a landing page, not
    // something that should re-fire. ?template= is the older form, still honoured.
    const route = inject(ActivatedRoute);
    const legacy = parseTemplateParam(route.snapshot.queryParamMap.get('template'));
    this.pendingTemplate.request(legacy ?? templateForTask(this.entry.task));

    inject(AnalyticsService).trackEvent('workspace_opened');
    void this.loadEntryFiles();

    effect(() => {
      if (!this.tourPending() || !this.store.sources().length) return;
      this.tourPending.set(false);
      // Let the data and the Pipeline panel render before measuring the first stop.
      setTimeout(() => this.startTour(), 400);
    });
  }

  protected startTour(): void {
    this.tour.start({ task: this.entry.task ?? 'none', entry_page: this.entry.entryPage ?? 'direct' });
  }

  /** A landing-page drop wins over the example link if both are somehow present. On a first
   *  visit with nothing else to show, the task's example data loads so the tour has
   *  something real to point at; the visitor's own file is never replaced. */
  private async loadEntryFiles(): Promise<void> {
    const firstVisit = this.tour.shouldAutoStart();
    if (firstVisit) this.tourPending.set(true);
    if (this.entry.handoff) {
      const files = await takeHandedOffFiles();
      if (files.length) {
        this.incoming.push(files, false);
        return;
      }
    }
    if (this.entry.example || firstVisit) {
      try {
        this.incoming.push(await fetchExampleFiles(exampleFilesForTask(this.entry.task)), true);
      } catch {
        // Offline before the examples were ever cached: the file manager's own
        // "try with example data" button reports the error if clicked.
      }
    }
  }

  protected install(): void {
    void this.installPrompt.promptInstall();
  }

  protected openCookieSettings(): void {
    this.consent.reset();
  }

}
