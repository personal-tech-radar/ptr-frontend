import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ConsentService } from '../../../core/analytics/consent.service';

@Component({
  selector: 'app-consent-card',
  imports: [RouterLink],
  templateUrl: './consent-card.component.html',
  styleUrl: './consent-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConsentCardComponent {
  protected readonly consent = inject(ConsentService);
  protected readonly cookiePolicyId = 'ea7c439b-ae6d-4ed6-8c31-e932eb724e49';
}
