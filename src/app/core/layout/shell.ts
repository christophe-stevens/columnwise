import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { PipelineStore } from '../../data/store/pipeline-store';
import { FileManager } from '../../features/file-manager/file-manager';
import { PipelineBuilder } from '../../features/pipeline-builder/pipeline-builder';
import { ExportPanel } from '../../features/export/export-panel';
import { ImportPanel } from '../../features/export/import-panel';
import { LicenseBadge } from '../../features/license/license-badge';
import { SavedPipelinesPanel } from '../../features/saved-pipelines/saved-pipelines-panel';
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

@Component({
  selector: 'app-shell',
  imports: [FileManager, PipelineBuilder, ExportPanel, ImportPanel, LicenseBadge, SavedPipelinesPanel],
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
  }

  /** A landing-page drop wins over the example link if both are somehow present. */
  private async loadEntryFiles(): Promise<void> {
    if (this.entry.handoff) {
      const files = await takeHandedOffFiles();
      if (files.length) {
        this.incoming.push(files, false);
        return;
      }
    }
    if (this.entry.example) {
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

  protected renamePipeline(rawName: string): void {
    const name = rawName.trim() || 'Untitled pipeline';
    this.store.pipelineMeta.update((meta) => ({ ...meta, name }));
  }
}
