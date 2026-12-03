import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ConsentBanner } from './core/consent-banner/consent-banner';
import { AppUpdateService } from './core/app-update.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ConsentBanner],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App {
  protected readonly update = inject(AppUpdateService);

  constructor() {
    this.update.start();
  }
}
