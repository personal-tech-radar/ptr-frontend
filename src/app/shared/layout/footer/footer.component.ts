import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { catchError, map, of, shareReplay } from 'rxjs';
import { FrontendApiService } from '../../../core/api/frontend-api.service';
import { ConsentService } from '../../../core/analytics/consent.service';
import { APP_CONFIG } from '../../../core/config/app-config';

@Component({
  selector: 'app-footer',
  imports: [AsyncPipe, RouterLink],
  templateUrl: './footer.component.html',
  styleUrl: './footer.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FooterComponent {
  readonly divider = input(true);
  protected readonly consent = inject(ConsentService);
  readonly pages$ = inject(FrontendApiService)
    .infoPages()
    .pipe(
      map((pages) => {
        const order = ['Legal Notice', 'Privacy Policy', 'Cookies Policy'];
        const filtered = pages
          .filter((page) => order.includes(page.title))
          .sort((a, b) => order.indexOf(a.title) - order.indexOf(b.title));
        const policyId = APP_CONFIG.analytics.cookiePolicyId;
        if (!policyId) return filtered;
        const policy = filtered.find((page) => page.title === 'Cookies Policy');
        if (policy)
          return filtered.map((page) => (page === policy ? { ...page, id: policyId } : page));
        return [
          ...filtered,
          { id: policyId, title: 'Cookies Policy', isActive: true, createdAt: '', updatedAt: '' },
        ];
      }),
      catchError(() => of([])),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
}
