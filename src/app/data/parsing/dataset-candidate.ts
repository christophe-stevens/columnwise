import { Source } from '../models/source.model';

/**
 * One discoverable table inside a file that may hold more than one (an xlsx workbook with
 * several sheets or several tables per sheet; an R .RData workspace or a .rds list-of-tables).
 * `buildSource` is lazy so a file with many candidates only pays to materialize the ones the
 * user actually picks in the multi-candidate UI.
 */
export interface DatasetCandidate {
  name: string;
  buildSource: () => Source;
}

export type MultiSourceLoadResult = { ok: true; candidates: DatasetCandidate[] } | { ok: false; error: string };
