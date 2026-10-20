import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { PipelineStore } from '../../data/store/pipeline-store';
import { FileManager } from '../../features/file-manager/file-manager';
import { PipelineBuilder } from '../../features/pipeline-builder/pipeline-builder';
import { ExportPanel } from '../../features/export/export-panel';
import { ImportPanel } from '../../features/export/import-panel';
import { LicenseBadge } from '../../features/license/license-badge';
import { SavedPipelinesPanel } from '../../features/saved-pipelines/saved-pipelines-panel';
import { TaskPicker } from '../../features/task-picker/task-picker';
import { PendingTemplateService } from '../pending-template.service';
import { parseTemplateParam } from '../../data/models/template.model';
import { OfflineStatusService } from '../offline-status.service';
import { InstallPromptService } from '../install-prompt.service';
import { AnalyticsService } from '../analytics.service';
import { ConsentService } from '../consent.service';

@Component({
  selector: 'app-shell',
  imports: [FileManager, PipelineBuilder, ExportPanel, ImportPanel, LicenseBadge, SavedPipelinesPanel, TaskPicker],
  templateUrl: './shell.html',
  styleUrl: './shell.css'
})
export class Shell {
  protected readonly store = inject(PipelineStore);
  private readonly pendingTemplate = inject(PendingTemplateService);
  private readonly offlineStatus = inject(OfflineStatusService);
  private readonly installPrompt = inject(InstallPromptService);
  private readonly consent = inject(ConsentService);

  protected readonly offline = this.offlineStatus.offline;
  protected readonly installAvailable = this.installPrompt.available;

  /** Once true (task chosen, or explicitly skipped), stays true for the rest of the session
   *  even if the pipeline is later emptied out again — we don't want the home screen to
   *  reappear and steal focus mid-work. */
  private readonly taskPickerDismissed = signal(false);

  /** Shown only on a genuinely empty, untouched workspace — not once a task/template has
   *  already been chosen (from a landing-page link, say) or the user has started building. */
  protected readonly showTaskPicker = computed(
    () =>
      !this.taskPickerDismissed() &&
      this.store.sources().length === 0 &&
      this.store.steps().length === 0 &&
      !this.pendingTemplate.pending()
  );

  constructor() {
    // Snapshot only, not a subscription — a ?template= param is meant as an entry-point
    // hint (from a tool landing page), not something that should re-fire on in-app
    // navigation (there isn't any in this single-route app, but stay explicit about intent).
    const route = inject(ActivatedRoute);
    const raw = route.snapshot.queryParamMap.get('template');
    this.pendingTemplate.request(parseTemplateParam(raw));

    inject(AnalyticsService).trackEvent('workspace_opened');
  }

  protected dismissTaskPicker(): void {
    this.taskPickerDismissed.set(true);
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
