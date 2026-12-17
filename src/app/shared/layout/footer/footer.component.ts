import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { catchError, map, of, shareReplay } from 'rxjs';
import { FrontendApiService } from '../../../core/api/frontend-api.service';

@Component({
  selector: 'app-footer',
  imports: [AsyncPipe, RouterLink],
  templateUrl: './footer.component.html',
  styleUrl: './footer.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FooterComponent {
  readonly divider = input(true);
  readonly pages$ = inject(FrontendApiService)
    .infoPages()
    .pipe(
      map((pages) => {
        const order = ['Terms of Use', 'Terms', 'Legal Notice', 'Privacy Policy', 'Cookies Policy'];
        return pages
          .filter((page) => page.isActive)
          .map((page, index) => ({ page, index }))
          .sort((a, b) => {
            const orderA = order.indexOf(a.page.title);
            const orderB = order.indexOf(b.page.title);
            return (
              (orderA < 0 ? order.length : orderA) - (orderB < 0 ? order.length : orderB) ||
              a.index - b.index
            );
          })
          .map(({ page }) => page);
      }),
      catchError(() => of([])),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
}
