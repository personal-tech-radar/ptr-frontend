import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ConsentService } from '../../../core/analytics/consent.service';
import { EmailActionNoticeService } from '../../../core/notice/email-action-notice.service';
import { CardShellComponent } from '../card-shell/card-shell.component';

@Component({
  selector: 'app-consent-card',
  imports: [RouterLink, CardShellComponent],
  templateUrl: './consent-card.component.html',
  styleUrl: './consent-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConsentCardComponent {
  protected readonly consent = inject(ConsentService);
  protected readonly emailActionNotice = inject(EmailActionNoticeService);
  protected readonly cookiePolicyId = 'ea7c439b-ae6d-4ed6-8c31-e932eb724e49';
}
