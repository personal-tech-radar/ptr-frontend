import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ConsentService } from '../../../core/analytics/consent.service';
import { APP_CONFIG } from '../../../core/config/app-config';

@Component({
  selector: 'app-consent-card',
  imports: [RouterLink],
  templateUrl: './consent-card.component.html',
  styleUrl: './consent-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConsentCardComponent {
  protected readonly consent = inject(ConsentService);
  protected readonly cookiePolicyId = APP_CONFIG.analytics.cookiePolicyId;
}
