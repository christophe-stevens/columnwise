import { Component, input, output } from '@angular/core';
import { InputOption } from '../../../../data/engine/resolve-input';
import { StepInputRef, refKey } from '../../../../data/models/step.model';

/** The "Input" dropdown every step editor needs (a source file or a prior step's output) —
 *  shared so it's wired identically everywhere, not just on Join's left/right pickers. */
@Component({
  selector: 'app-input-source-picker',
  templateUrl: './input-source-picker.html'
})
export class InputSourcePicker {
  readonly value = input.required<StepInputRef>();
  readonly options = input.required<InputOption[]>();
  readonly changed = output<StepInputRef>();

  protected readonly keyForRef = refKey;

  protected onChange(key: string): void {
    const opt = this.options().find((o) => o.key === key);
    if (opt) this.changed.emit(opt.ref);
  }
}
