import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { PipelineStore } from '../../../../data/store/pipeline-store';
import { DeriveStep } from '../../../../data/models/step.model';
import { ExpressionEvaluatorService } from '../../../../data/expression/expression-evaluator.service';
import { ExpressionSuggestion, getExpressionSuggestions } from '../../../../data/expression/expression-autocomplete';
import { resolveTable } from '../../../../data/engine/resolve-input';
import { StepPreview } from '../../step-preview';

@Component({
  selector: 'app-derive-step-editor',
  imports: [StepPreview],
  templateUrl: './derive-step-editor.html',
  styleUrl: './derive-step-editor.css'
})
export class DeriveStepEditor {
  readonly step = input.required<DeriveStep>();

  private readonly store = inject(PipelineStore);
  private readonly evaluator = inject(ExpressionEvaluatorService);

  protected readonly availableColumns = computed(
    () => resolveTable(this.step().input, this.store.sources(), this.store.runResult())?.columns.map((c) => c.name) ?? []
  );

  protected readonly draftMode = linkedSignal(() => this.step().mode);
  protected readonly draftTargetColumnName = linkedSignal(() => this.step().targetColumnName);
  protected readonly draftExpression = linkedSignal(() => this.step().expression);
  protected readonly draftDropColumns = linkedSignal<string[]>(() => this.step().dropSourceColumns);
  protected readonly draftQuarantine = linkedSignal(() => this.step().quarantineOnError);

  protected readonly suggestions = signal<ExpressionSuggestion[]>([]);
  protected readonly expressionError = signal<string | null>(null);

  protected onExpressionInput(event: Event): void {
    const el = event.target as HTMLTextAreaElement;
    this.draftExpression.set(el.value);
    this.suggestions.set(getExpressionSuggestions(el.value, el.selectionStart ?? el.value.length, this.availableColumns()));
    this.expressionError.set(null);
  }

  protected pickSuggestion(s: ExpressionSuggestion): void {
    const text = this.draftExpression();
    const match = /[A-Za-z0-9_]*$/.exec(text);
    const start = match ? text.length - match[0].length : text.length;
    const insertion = s.label + (s.kind === 'function' ? '(' : '');
    this.draftExpression.set(text.slice(0, start) + insertion);
    this.suggestions.set([]);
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
