import { afterNextRender, ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { AuthSessionService } from './core/auth/auth-session.service';
import { ConsentService } from './core/analytics/consent.service';
import { AnalyticsService } from './core/analytics/analytics.service';
import { ConsentCardComponent } from './shared/layout/consent-card/consent-card.component';
import { RouteSeoService } from './core/seo/route-seo.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ConsentCardComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent {
  private readonly session = inject(AuthSessionService);
  private readonly consent = inject(ConsentService);
  private readonly analytics = inject(AnalyticsService);
  private readonly seo = inject(RouteSeoService);
  constructor() {
    this.seo.start();
    afterNextRender(() => {
      this.consent.initialize();
      this.analytics.start();
      this.session.restore().subscribe();
    });
  }
}
