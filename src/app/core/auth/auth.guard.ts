import { inject, PLATFORM_ID } from '@angular/core';
import { isPlatformServer } from '@angular/common';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';

import { AuthSessionService } from './auth-session.service';
import { isEmailAction } from '../notice/email-action-notice.service';

export const authGuard: CanActivateFn = (route, state) => {
  if (isPlatformServer(inject(PLATFORM_ID))) return true;
  const session = inject(AuthSessionService);
  const router = inject(Router);
  return session.restore().pipe(
    map((user) => {
      if (user) {
        const action = route.queryParamMap.get('emailAction');
        if (
          !user.onboardingCompletedAt &&
          route.routeConfig?.path === 'radar' &&
          isEmailAction(action)
        ) {
          return router.createUrlTree(['/onboarding'], { queryParams: { emailAction: action } });
        }
        return true;
      }
      return router.createUrlTree(['/login'], {
        queryParams: { returnUrl: safeReturnUrl(state.url) },
      });
    }),
    catchError(() =>
      of(
        router.createUrlTree(['/login'], { queryParams: { returnUrl: safeReturnUrl(state.url) } }),
      ),
    ),
  );
};

export const guestGuard: CanActivateFn = () => {
  if (isPlatformServer(inject(PLATFORM_ID))) return true;
  const session = inject(AuthSessionService);
  const router = inject(Router);
  return session.restore().pipe(
    map((user) => (user ? router.createUrlTree(['/profile']) : true)),
    catchError(() => of(true)),
  );
};

export const homeGuard: CanActivateFn = () => {
  if (isPlatformServer(inject(PLATFORM_ID))) return true;
  const session = inject(AuthSessionService);
  const router = inject(Router);
  return session.restore().pipe(
    map((user) => (user ? router.createUrlTree(['/radar']) : true)),
    catchError(() => of(true)),
  );
};

export function safeReturnUrl(value: string | null): string {
  return value?.startsWith('/') && !value.startsWith('//') ? value : '/radar';
}
