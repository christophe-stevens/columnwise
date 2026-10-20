import { Injectable, signal } from '@angular/core';
import { TemplateKind } from '../data/models/template.model';

/**
 * Deliberately separate from PipelineStore — that store stays scoped to the actual
 * pipeline document (sources/steps/meta). This is transient UI intent: "a tool page asked
 * the workspace to set up a merge step" — read once by Shell from the URL, consumed once
 * by PipelineBuilder once enough sources exist, then cleared.
 */
@Injectable({ providedIn: 'root' })
export class PendingTemplateService {
  readonly pending = signal<TemplateKind | null>(null);

  request(kind: TemplateKind | null): void {
    if (kind) this.pending.set(kind);
  }

  clear(): void {
    this.pending.set(null);
  }
}
