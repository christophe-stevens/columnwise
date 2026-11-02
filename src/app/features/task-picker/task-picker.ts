import { Component, inject, output } from '@angular/core';
import { PendingTemplateService } from '../../core/pending-template.service';
import { TemplateKind } from '../../data/models/template.model';
import { AnalyticsService } from '../../core/analytics.service';

interface Task {
  kind: TemplateKind | null;
  title: string;
  description: string;
}

/** null kind = no pipeline step to pre-configure (e.g. a plain format conversion). */
const TASKS: readonly Task[] = [
  { kind: 'merge', title: 'Combine two files', description: 'Match rows across two files, like adding visit dates to a patient list.' },
  { kind: 'split', title: 'Tidy a messy export', description: 'Clean up a column, or split one column into several.' },
  { kind: 'aggregate', title: 'Summarise by group', description: 'Totals, counts or averages grouped by a column.' },
  { kind: 'key-check', title: 'Check for duplicates', description: 'Find rows that share the same ID when they shouldn’t.' },
  { kind: 'dedupe', title: 'Remove duplicates', description: 'Drop repeated rows, keeping the most complete copy of each.' },
  { kind: null, title: 'Convert a file', description: 'Turn a CSV into Excel, or the other way round. No setup needed.' }
];

@Component({
  selector: 'app-task-picker',
  templateUrl: './task-picker.html',
  styleUrl: './task-picker.css'
})
export class TaskPicker {
  private readonly pendingTemplate = inject(PendingTemplateService);
  private readonly analytics = inject(AnalyticsService);
  protected readonly tasks = TASKS;

  readonly dismissed = output<void>();

  protected pick(kind: TemplateKind | null): void {
    if (kind) this.pendingTemplate.request(kind);
    this.analytics.trackEvent('task_picked', { task: kind ?? 'convert' });
    this.dismissed.emit();
  }

  protected skip(): void {
    this.dismissed.emit();
  }
}
