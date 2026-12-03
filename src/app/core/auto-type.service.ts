import { Injectable, inject, signal } from '@angular/core';
import { EntryContextService } from './entry-context.service';

/**
 * "Detect column types automatically". Off by default (convert, deduplicate, merge, split are
 * lossless: values kept exactly as in the file, nothing set aside); on for the data
 * management workflow (profile / clean / harmonise), where set-aside rows are explained.
 */
@Injectable({ providedIn: 'root' })
export class AutoTypeService {
  readonly enabled = signal(inject(EntryContextService).params.task === 'data-management');
}
