import { FilterOperator, Step, StepInputRef } from '../../data/models/step.model';
import { DedupeDiagnostics, ExecutedStep, FilterDiagnostics, JoinDiagnostics, ReplaceDiagnostics, SetTypesDiagnostics } from '../../data/models/pipeline.model';

export interface StepDescription {
  /** What the step does, in plain words: "Remove duplicate rows by patient_id". */
  title: string;
  /** What it did to the data: "152 removed, 9,848 kept". Null before it has run. */
  result: string | null;
  /** True when the step still needs a choice from the user before it can run. */
  needsSetup: boolean;
}

export interface DescribeContext {
  /** Display name of a step input: a file name, or "step 2". */
  refLabel(ref: StepInputRef): string;
}

const n = (x: number) => x.toLocaleString('en-GB');
const plural = (x: number, one: string, many = one + 's') => `${n(x)} ${x === 1 ? one : many}`;
const list = (names: string[]) => (names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`);

const OPERATOR_WORDS: Record<FilterOperator, string> = {
  eq: 'is',
  neq: 'is not',
  gt: 'is greater than',
  lt: 'is less than',
  gte: 'is at least',
  lte: 'is at most',
  contains: 'contains',
  notContains: 'does not contain',
  startsWith: 'starts with',
  endsWith: 'ends with',
  isEmpty: 'is empty',
  isNotEmpty: 'is not empty'
};

/** One numbered line per pipeline step, e.g. "Remove duplicate rows by patient_id: 152
 *  removed, 9,848 kept". Pure, so the wording is unit-tested. */
export function describeStep(step: Step, ex: ExecutedStep | undefined, ctx: DescribeContext): StepDescription {
  const ran = ex && !ex.blocked;
  const rows = ran ? ex.output.rows.length : 0;
  const setup = (title: string, hint: string): StepDescription => ({ title, result: hint, needsSetup: true });

  switch (step.type) {
    case 'setTypes': {
      if (!step.columns.length) return setup('Set column types', 'Click “Guess types” or choose a type per column');
      const cast = step.columns.filter((c) => c.type !== 'string').length;
      const title = cast ? `Set the type of ${plural(cast, 'column')}` : `Treat ${plural(step.columns.length, 'column')} as text`;
      if (!ran) return { title, result: null, needsSetup: false };
      const setAside = (ex.diagnostics as SetTypesDiagnostics | undefined)?.setAsideRowCount ?? 0;
      return { title, result: setAside ? `${n(setAside)} set aside, ${n(rows)} kept` : `all ${plural(rows, 'row')} fit`, needsSetup: false };
    }
    case 'dedupe': {
      const by =
        step.compareMode === 'onlyThese'
          ? step.columns.length
            ? ` by ${list(step.columns)}`
            : ''
          : step.compareMode === 'allExcept'
            ? ` ignoring ${list(step.columns)}`
            : '';
      const title = step.compareMode === 'allColumns' ? 'Remove exact duplicate rows' : `Remove duplicate rows${by}`;
      if (step.compareMode === 'onlyThese' && !step.columns.length) return setup('Remove duplicate rows', 'Choose the ID column(s)');
      if (!ran) return { title, result: null, needsSetup: false };
      const d = ex.diagnostics as DedupeDiagnostics | undefined;
      const removed = d?.removedRowCount ?? 0;
      return { title, result: `${n(removed)} removed, ${n(rows)} kept`, needsSetup: false };
    }
    case 'filter': {
      if (step.mode === 'column' && !step.column) return setup('Filter rows', 'Choose a column and a condition');
      if (step.mode === 'expression' && !step.expression.trim()) return setup('Filter rows', 'Type a formula');
      const valueless = step.operator === 'isEmpty' || step.operator === 'isNotEmpty';
      const title =
        step.mode === 'column'
          ? `Keep rows where ${step.column} ${OPERATOR_WORDS[step.operator]}${valueless ? '' : ` "${step.compareValue}"`}`
          : 'Keep rows matching a formula';
      if (!ran) return { title, result: null, needsSetup: false };
      const removed = (ex.diagnostics as FilterDiagnostics | undefined)?.excludedRowCount ?? 0;
      return { title, result: `${n(rows)} kept, ${n(removed)} removed`, needsSetup: false };
    }
    case 'replace': {
      if (step.scope === 'oneColumn' && !step.column) return setup('Recode values', 'Choose a column');
      const pairs = step.pairs.filter((p) => p.from !== '');
      if (!pairs.length) return setup('Recode values', 'Add a value to change');
      const title = step.scope === 'oneColumn' ? `Recode ${plural(pairs.length, 'value')} in ${step.column}` : `Replace ${plural(pairs.length, 'value')} in all columns`;
      if (!ran) return { title, result: null, needsSetup: false };
      const changed = (ex.diagnostics as ReplaceDiagnostics | undefined)?.cellsChanged ?? 0;
      return { title, result: `${plural(changed, 'cell')} changed`, needsSetup: false };
    }
    case 'rename': {
      const pairs = step.renames.filter((p) => p.from && p.to.trim() && p.to.trim() !== p.from);
      if (!pairs.length) return setup('Rename columns', 'Type a new name');
      const title = pairs.length === 1 ? `Rename ${pairs[0].from} to ${pairs[0].to.trim()}` : `Rename ${plural(pairs.length, 'column')}`;
      return { title, result: ran ? `${plural(rows, 'row')}, all kept` : null, needsSetup: false };
    }
    case 'derive': {
      if (!step.expression.trim()) return setup(step.mode === 'newColumn' ? 'Add a column' : 'Change a column', 'Type a formula');
      const title = step.mode === 'newColumn' ? `Add column ${step.targetColumnName}` : `Change column ${step.targetColumnName}`;
      if (!ran) return { title, result: null, needsSetup: false };
      const setAside = ex.quarantine?.rows.length ?? 0;
      return { title, result: setAside ? `${n(rows)} kept, ${n(setAside)} set aside` : `${plural(rows, 'row')}`, needsSetup: false };
    }
    case 'join': {
      if (!step.leftKeys.length || !step.rightKeys.length) return setup(`Merge with ${ctx.refLabel(step.right)}`, 'Choose the shared ID column');
      const title = `Merge with ${ctx.refLabel(step.right)} on ${list(step.leftKeys)}`;
      if (!step.confirmed) {
        const d = ex?.diagnostics as JoinDiagnostics | undefined;
        return { title, result: d ? `Check and confirm: ${plural(d.expectedOutputRowCount, 'row')} expected` : 'Check and confirm the merge', needsSetup: true };
      }
      return { title, result: ran ? `${plural(rows, 'row')}` : null, needsSetup: false };
    }
    case 'selectColumns': {
      if (!step.columns.length) return setup(step.mode === 'keep' ? 'Keep columns' : 'Remove columns', 'Choose columns');
      const title = step.mode === 'keep' ? `Keep ${plural(step.columns.length, 'column')}` : `Remove ${plural(step.columns.length, 'column')}`;
      return { title, result: ran ? `${plural(ex.output.columns.length, 'column')} left` : null, needsSetup: false };
    }
    case 'aggregate': {
      if (!step.metrics.length && !step.groupBy.length) return setup('Summarise', 'Choose what to group by and count');
      const title = step.groupBy.length ? `Summarise by ${list(step.groupBy)}` : 'Summarise all rows';
      return { title, result: ran ? `${plural(rows, 'group')}` : null, needsSetup: false };
    }
  }
}
