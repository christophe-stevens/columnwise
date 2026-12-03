import { Injectable } from '@angular/core';
import { EntryParams, parseEntryParams } from './entry-context';

/** How this visit entered the workspace (task, landing page, example/handoff), read once
 *  from the URL at startup. */
@Injectable({ providedIn: 'root' })
export class EntryContextService {
  readonly params: EntryParams = parseEntryParams(typeof location === 'undefined' ? '' : location.search);
}
