import { ChangeDetectionStrategy, Component, HostListener, inject, output } from '@angular/core';
import { EmailActionNoticeService } from '../../../core/notice/email-action-notice.service';
import { CardShellComponent } from '../card-shell/card-shell.component';

@Component({
  selector: 'app-email-action-notice',
  imports: [CardShellComponent],
  templateUrl: './email-action-notice.component.html',
  styleUrl: './email-action-notice.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmailActionNoticeComponent {
  protected readonly notice = inject(EmailActionNoticeService);
  readonly savedRequested = output<void>();

  @HostListener('document:keydown.escape')
  protected dismissOnEscape(): void {
    if (this.notice.action()) this.notice.dismiss();
  }

  protected dismiss(): void {
    this.notice.dismiss();
  }

  protected viewSaved(): void {
    this.savedRequested.emit();
    this.dismiss();
  }
}
