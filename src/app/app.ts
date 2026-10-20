import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ConsentBanner } from './core/consent-banner/consent-banner';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ConsentBanner],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App {}
