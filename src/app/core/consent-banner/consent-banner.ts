import { Component, inject } from '@angular/core';
import { ConsentService } from '../consent.service';

@Component({
  selector: 'app-consent-banner',
  templateUrl: './consent-banner.html',
  styleUrl: './consent-banner.css'
})
export class ConsentBanner {
  protected readonly consent = inject(ConsentService);
}
