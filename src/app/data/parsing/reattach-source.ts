import { Source, SourceRef } from '../models/source.model';

/**
 * Re-stamps a freshly loaded file with the original SourceRef's id so pipeline steps
 * (which reference that id) resolve correctly after import. FileLoaderService always
 * assigns a fresh random id — correct for a normal "add file," wrong for reattachment,
 * where the loaded file must take on the identity the exported spec already committed to.
 */
export function reattachSource(loaded: Source, ref: SourceRef): Source {
  return { ...loaded, id: ref.id };
}
