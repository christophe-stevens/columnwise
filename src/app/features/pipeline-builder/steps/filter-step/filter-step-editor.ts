import { Component, ElementRef, computed, inject, input, linkedSignal, signal, viewChild } from '@angular/core';
import { PipelineStore } from '../../../../data/store/pipeline-store';
import { FilterStep, FilterOperator, StepInputRef } from '../../../../data/models/step.model';
import { ColumnType } from '../../../../data/models/column.model';
import { ExpressionEvaluatorService } from '../../../../data/expression/expression-evaluator.service';
import { ExpressionSuggestion, getExpressionSuggestions } from '../../../../data/expression/expression-autocomplete';
import { InputOption, listAvailableInputs, resolveTable } from '../../../../data/engine/resolve-input';
import { StepPreview } from '../../step-preview';
import { InputSourcePicker } from '../input-source-picker/input-source-picker';

const NUMERIC_OR_DATE_OPERATORS: FilterOperator[] = ['eq', 'neq', 'gt', 'lt', 'gte', 'lte', 'isEmpty', 'isNotEmpty'];
const BOOLEAN_OPERATORS: FilterOperator[] = ['eq', 'neq', 'isEmpty', 'isNotEmpty'];
const STRING_OPERATORS: FilterOperator[] = ['eq', 'neq', 'contains', 'notContains', 'startsWith', 'endsWith', 'isEmpty', 'isNotEmpty'];

const TEXT_OPERATORS = new Set<FilterOperator>(['contains', 'notContains', 'startsWith', 'endsWith']);
const VALUELESS_OPERATORS = new Set<FilterOperator>(['isEmpty', 'isNotEmpty']);

const OPERATOR_LABELS: Record<FilterOperator, string> = {
  eq: 'equals',
  neq: 'does not equal',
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

function operatorsForType(type: ColumnType | undefined): FilterOperator[] {
  if (type === 'numeric' || type === 'date') return NUMERIC_OR_DATE_OPERATORS;
  if (type === 'boolean') return BOOLEAN_OPERATORS;
  return STRING_OPERATORS;
}

@Component({
  selector: 'app-filter-step-editor',
  imports: [StepPreview, InputSourcePicker],
  templateUrl: './filter-step-editor.html',
  styleUrl: './filter-step-editor.css'
})
export class FilterStepEditor {
  readonly step = input.required<FilterStep>();

  private readonly store = inject(PipelineStore);
  private readonly evaluator = inject(ExpressionEvaluatorService);

  protected readonly operatorLabels = OPERATOR_LABELS;

  protected readonly inputOptions = computed<InputOption[]>(() =>
    listAvailableInputs(this.store.sources(), this.store.steps(), this.step().id)
  );
  protected readonly draftInput = linkedSignal<StepInputRef>(() => this.step().input);

  protected readonly availableColumns = computed(
    () => resolveTable(this.draftInput(), this.store.sources(), this.store.runResult())?.columns ?? []
  );
  protected readonly availableColumnNames = computed(() => this.availableColumns().map((c) => c.name));

  protected readonly draftMode = linkedSignal(() => this.step().mode);
  protected readonly draftColumn = linkedSignal(() => this.step().column);
  protected readonly draftOperator = linkedSignal(() => this.step().operator);
  protected readonly draftCompareValue = linkedSignal(() => this.step().compareValue);
  protected readonly draftCaseSensitive = linkedSignal(() => this.step().caseSensitive);
  protected readonly draftExpression = linkedSignal(() => this.step().expression);

  protected readonly availableOperators = computed(() => {
    const col = this.availableColumns().find((c) => c.name === this.draftColumn());
    return operatorsForType(col?.type);
  });

  protected readonly showCompareValue = computed(() => !VALUELESS_OPERATORS.has(this.draftOperator()));
  protected readonly showCaseSensitive = computed(() => TEXT_OPERATORS.has(this.draftOperator()));

  protected readonly suggestions = signal<ExpressionSuggestion[]>([]);
  protected readonly expressionError = signal<string | null>(null);

  private readonly exprTextarea = viewChild<ElementRef<HTMLTextAreaElement>>('exprTextarea');
  /** Last cursor position seen while typing — a suggestion click blurs the textarea before
   *  its own click handler runs, so live el.selectionStart can't be trusted at pick time. */
  private cursorPos = 0;

  protected onColumnChange(name: string): void {
    this.draftColumn.set(name);
    // The previously-chosen operator may not apply to the newly-selected column's type.
    const allowed = operatorsForType(this.availableColumns().find((c) => c.name === name)?.type);
    if (!allowed.includes(this.draftOperator())) this.draftOperator.set(allowed[0]);
  }

  protected onExpressionInput(event: Event): void {
    const el = event.target as HTMLTextAreaElement;
    this.draftExpression.set(el.value);
    this.cursorPos = el.selectionStart ?? el.value.length;
    this.suggestions.set(getExpressionSuggestions(el.value, this.cursorPos, this.availableColumnNames()));
    this.expressionError.set(null);
  }

  protected pickSuggestion(s: ExpressionSuggestion): void {
    const text = this.draftExpression();
    const textBeforeCursor = text.slice(0, this.cursorPos);
    const match = /[A-Za-z0-9_]*$/.exec(textBeforeCursor);
    const start = match ? this.cursorPos - match[0].length : this.cursorPos;
    const insertion = s.label + (s.kind === 'function' ? '(' : '');
    const newCursor = start + insertion.length;

    this.draftExpression.set(text.slice(0, start) + insertion + text.slice(this.cursorPos));
    this.cursorPos = newCursor;
    this.suggestions.set([]);

    queueMicrotask(() => {
      const el = this.exprTextarea()?.nativeElement;
      if (!el) return;
      el.focus();
      el.setSelectionRange(newCursor, newCursor);
    });
  }

  protected apply(): void {
    if (this.draftMode() === 'column') {
      if (!this.draftColumn()) {
        this.expressionError.set('Choose a column.');
        return;
      }
    } else {
      const expression = this.draftExpression().trim();
      if (!expression) {
        this.expressionError.set('Enter an expression.');
        return;
      }
      try {
        this.evaluator.parse(expression, this.availableColumnNames());
      } catch (e) {
        this.expressionError.set((e as Error).message);
        return;
      }
    }

    this.store.updateStep(this.step().id, {
      input: this.draftInput(),
      mode: this.draftMode(),
      column: this.draftColumn(),
      operator: this.draftOperator(),
      compareValue: this.draftCompareValue(),
      caseSensitive: this.draftCaseSensitive(),
      expression: this.draftExpression().trim()
    });
    this.suggestions.set([]);
    this.expressionError.set(null);
  }
}
