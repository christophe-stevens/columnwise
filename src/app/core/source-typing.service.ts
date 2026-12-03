import { Injectable, inject } from '@angular/core';
import { PipelineStore } from '../data/store/pipeline-store';
import { TypeInferenceService } from '../data/parsing/type-inference.service';
import { restoreSetAside, retypeSource } from '../data/parsing/set-aside';
import { ColumnKind } from '../data/util/column-kind';
import { ColumnType } from '../data/models/column.model';
import { AutoTypeService } from './auto-type.service';
import { AnalyticsService } from './analytics.service';

const KIND_TO_TYPE: Record<ColumnKind, ColumnType> = { number: 'numeric', date: 'date', text: 'string', category: 'string' };

/** Every way a loaded source gets re-typed in place. Re-typing rebuilds from the rows as
 *  read, so nothing is ever lost by switching back and forth; the pipeline re-runs on its own. */
@Injectable({ providedIn: 'root' })
export class SourceTypingService {
  private readonly store = inject(PipelineStore);
  private readonly typeInference = inject(TypeInferenceService);
  private readonly autoType = inject(AutoTypeService);
  private readonly analytics = inject(AnalyticsService);

  setAutoType(on: boolean): void {
    if (on === this.autoType.enabled()) return;
    this.autoType.enabled.set(on);
    this.analytics.trackEvent(on ? 'autotype_enabled' : 'autotype_disabled');
    for (const source of this.store.sources()) {
      this.store.replaceSource(retypeSource(source, { autoType: on }, this.typeInference));
    }
  }

  /** A click on a column's type badge: number / date / text / category. Re-validates at once. */
  setKind(sourceId: string, column: string, kind: ColumnKind): void {
    const source = this.store.sources().find((s) => s.id === sourceId);
    if (!source) return;
    const typeOverrides = { ...(source.typeOverrides ?? {}), [column]: KIND_TO_TYPE[kind] };
    const others = (source.categoryColumns ?? []).filter((c) => c !== column);
    const categoryColumns = kind === 'category' ? [...others, column] : others;
    this.store.replaceSource(retypeSource({ ...source, typeOverrides, categoryColumns }, { autoType: this.autoType.enabled() }, this.typeInference));
    this.analytics.trackEvent('column_type_changed', { to: kind });
  }

  restore(sourceId: string): void {
    const source = this.store.sources().find((s) => s.id === sourceId);
    if (source) this.store.replaceSource(restoreSetAside(source, { autoType: this.autoType.enabled() }, this.typeInference));
  }

  keepAllAsText(sourceId: string): void {
    const source = this.store.sources().find((s) => s.id === sourceId);
    if (!source) return;
    const typeOverrides = Object.fromEntries(source.table.columns.map((c) => [c.name, 'string' as ColumnType]));
    this.store.replaceSource(retypeSource({ ...source, typeOverrides, categoryColumns: [] }, { autoType: this.autoType.enabled() }, this.typeInference));
  }

  /** The source a column's kind should be read from, for display. */
  kindOverride(sourceId: string | undefined, column: string): ColumnKind | null {
    const source = sourceId ? this.store.sources().find((s) => s.id === sourceId) : undefined;
    if (!source) return null;
    if (source.categoryColumns?.includes(column)) return 'category';
    const forced = source.typeOverrides?.[column];
    if (!forced) return null;
    return forced === 'numeric' ? 'number' : forced === 'date' ? 'date' : 'text';
  }
}
