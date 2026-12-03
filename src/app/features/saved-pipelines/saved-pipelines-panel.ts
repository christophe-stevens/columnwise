import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { PipelineStore } from '../../data/store/pipeline-store';
import { SavedPipelinesService } from '../../data/store/saved-pipelines.service';
import { PipelineHandoffService } from '../export/pipeline-handoff.service';

@Component({
  selector: 'app-saved-pipelines-panel',
  imports: [DatePipe],
  templateUrl: './saved-pipelines-panel.html',
  styleUrl: './saved-pipelines-panel.css'
})
export class SavedPipelinesPanel {
  private readonly store = inject(PipelineStore);
  private readonly saved = inject(SavedPipelinesService);
  private readonly handoff = inject(PipelineHandoffService);

  protected readonly filterText = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly renamingId = signal<string | null>(null);
  protected readonly renameDraft = signal('');

  /** Bumped after any save/rename/remove to force the list to re-read localStorage — the
   *  service itself has no signal of its own (it's a thin localStorage wrapper). */
  private readonly refreshTick = signal(0);

  protected readonly filteredList = computed(() => {
    this.refreshTick(); // establish dependency so this recomputes after a mutation
    const query = this.filterText().trim().toLowerCase();
    const all = this.saved.list();
    return query ? all.filter((p) => p.name.toLowerCase().includes(query)) : all;
  });

  private refresh(): void {
    this.refreshTick.update((n) => n + 1);
  }

  protected startRename(id: string, currentName: string): void {
    this.renamingId.set(id);
    this.renameDraft.set(currentName);
  }

  protected async confirmRename(): Promise<void> {
    const id = this.renamingId();
    const name = this.renameDraft().trim();
    if (!id || !name) return;
    await this.saved.rename(id, name);
    this.renamingId.set(null);
    this.refresh();
  }

  protected cancelRename(): void {
    this.renamingId.set(null);
  }

  protected remove(id: string): void {
    this.saved.remove(id);
    this.refresh();
  }

  /** Hands the pipeline to ImportPanel's reattach + license-gated re-run flow. */
  protected load(id: string): void {
    const pipeline = this.saved.load(id);
    if (!pipeline) {
      this.error.set('Could not load that recipe. It may be corrupted.');
      return;
    }
    this.handoff.send(pipeline);
  }
}
