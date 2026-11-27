import { Component, ElementRef, computed, inject, input, linkedSignal, signal, viewChild } from '@angular/core';
import { PipelineStore } from '../../../../data/store/pipeline-store';
import { DeriveStep, StepInputRef } from '../../../../data/models/step.model';
import { ExpressionEvaluatorService } from '../../../../data/expression/expression-evaluator.service';
import { ExpressionSuggestion, getExpressionSuggestions } from '../../../../data/expression/expression-autocomplete';
import { InputOption, listAvailableInputs, resolveTable } from '../../../../data/engine/resolve-input';
import { StepPreview } from '../../step-preview';
import { InputSourcePicker } from '../input-source-picker/input-source-picker';

@Component({
  selector: 'app-derive-step-editor',
  imports: [StepPreview, InputSourcePicker],
  templateUrl: './derive-step-editor.html',
  styleUrl: './derive-step-editor.css'
})
export class DeriveStepEditor {
  readonly step = input.required<DeriveStep>();

  private readonly store = inject(PipelineStore);
  private readonly evaluator = inject(ExpressionEvaluatorService);

  protected readonly inputOptions = computed<InputOption[]>(() =>
    listAvailableInputs(this.store.sources(), this.store.steps(), this.step().id)
  );
  protected readonly draftInput = linkedSignal<StepInputRef>(() => this.step().input);

  protected readonly availableColumns = computed(
    () => resolveTable(this.draftInput(), this.store.sources(), this.store.runResult())?.columns.map((c) => c.name) ?? []
  );

  protected readonly draftMode = linkedSignal(() => this.step().mode);
  protected readonly draftTargetColumnName = linkedSignal(() => this.step().targetColumnName);
  protected readonly draftExpression = linkedSignal(() => this.step().expression);
  protected readonly draftDropColumns = linkedSignal<string[]>(() => this.step().dropSourceColumns);
  protected readonly draftQuarantine = linkedSignal(() => this.step().quarantineOnError);

  protected readonly suggestions = signal<ExpressionSuggestion[]>([]);
  protected readonly expressionError = signal<string | null>(null);

  private readonly exprTextarea = viewChild<ElementRef<HTMLTextAreaElement>>('exprTextarea');
  /** Last cursor position seen while typing — a suggestion click blurs the textarea before
   *  its own click handler runs, so live el.selectionStart can't be trusted at pick time. */
  private cursorPos = 0;

  protected onExpressionInput(event: Event): void {
    const el = event.target as HTMLTextAreaElement;
    this.draftExpression.set(el.value);
    this.cursorPos = el.selectionStart ?? el.value.length;
    this.suggestions.set(getExpressionSuggestions(el.value, this.cursorPos, this.availableColumns()));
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

  protected toggleDropColumn(name: string, checked: boolean): void {
    this.draftDropColumns.update((list) => (checked ? [...list, name] : list.filter((c) => c !== name)));
  }

  protected apply(): void {
    const expression = this.draftExpression().trim();
    if (!expression) {
      this.expressionError.set('Enter an expression.');
      return;
    }
    try {
      this.evaluator.parse(expression, this.availableColumns());
    } catch (e) {
      this.expressionError.set((e as Error).message);
      return;
    }
    if (!this.draftTargetColumnName().trim()) {
      this.expressionError.set('Enter a column name.');
      return;
    }

    this.store.updateStep(this.step().id, {
      input: this.draftInput(),
      mode: this.draftMode(),
      targetColumnName: this.draftTargetColumnName().trim(),
      expression,
      dropSourceColumns: this.draftMode() === 'newColumn' ? this.draftDropColumns() : [],
      quarantineOnError: this.draftQuarantine()
    });
    this.suggestions.set([]);
    this.expressionError.set(null);
  }
}
