import { Injectable, signal } from '@angular/core';
import { Pipeline } from '../../data/models/pipeline.model';

/**
 * Hands a Pipeline spec from SavedPipelinesPanel into ImportPanel so both "load a saved
 * pipeline" and "import an XML file" go through the exact same reattach-sources + license
 * gate flow, instead of duplicating that UI/logic in two places.
 */
@Injectable({ providedIn: 'root' })
export class PipelineHandoffService {
  readonly incoming = signal<Pipeline | null>(null);

  send(pipeline: Pipeline): void {
    this.incoming.set(pipeline);
  }

  clear(): void {
    this.incoming.set(null);
  }
}
