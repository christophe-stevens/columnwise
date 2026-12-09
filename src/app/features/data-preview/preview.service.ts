import { Injectable, signal } from '@angular/core';

/** What the preview dialog shows: a loaded file, the result after one step, or the
 *  pipeline's final result. */
export type PreviewTarget =
  | { kind: 'source'; id: string }
  | { kind: 'step'; id: string }
  /** The rows a step set aside or removed. */
  | { kind: 'stepRemoved'; id: string }
  | { kind: 'result' };

@Injectable({ providedIn: 'root' })
export class PreviewService {
  readonly target = signal<PreviewTarget | null>(null);

  open(target: PreviewTarget): void {
    this.target.set(target);
  }

  close(): void {
    this.target.set(null);
  }
}
