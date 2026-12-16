import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { Router } from '@angular/router';
import { of, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AnalyticsService } from '../../core/analytics/analytics.service';
import { FrontendApiService } from '../../core/api/frontend-api.service';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { User } from '../../core/models/api.models';
import { OnboardingPageComponent } from './onboarding-page.component';

const user: User = {
  id: 'user-1',
  email: 'person@example.com',
  displayName: 'Person',
  timezone: null,
  githubUrl: null,
  emailVerifiedAt: '2026-12-16T00:00:00Z',
  onboardingCompletedAt: null,
  createdAt: '2026-12-16T00:00:00Z',
  updatedAt: '2026-12-16T00:00:00Z',
};

describe('OnboardingPageComponent analytics hook', () => {
  let restore$: Subject<User | null>;
  let trackStart: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    restore$ = new Subject<User | null>();
    trackStart = vi.fn();
    TestBed.configureTestingModule({
      imports: [OnboardingPageComponent],
      providers: [
        {
          provide: AuthSessionService,
          useValue: {
            restore: () => restore$.asObservable(),
            updateUser: vi.fn(),
            authenticated: () => false,
            logout: () => of(undefined),
          },
        },
        {
          provide: AnalyticsService,
          useValue: {
            trackOnboardingStart: trackStart,
            trackOnboardingComplete: vi.fn(),
          },
        },
        {
          provide: FrontendApiService,
          useValue: {
            taxonomy: () => of([]),
            onboarding: () => of(user),
            infoPages: () => of([]),
          },
        },
        { provide: Router, useValue: { navigate: vi.fn() } },
        { provide: ActivatedRoute, useValue: { snapshot: {} } },
      ],
    });
  });

  it('waits for delayed client restore before sending onboarding_start', async () => {
    const fixture = TestBed.createComponent(OnboardingPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(trackStart).not.toHaveBeenCalled();

    restore$.next(user);
    expect(trackStart).toHaveBeenCalledOnce();
    expect(trackStart).toHaveBeenCalledWith('user-1');
  });

  it('does not send onboarding_start when restore fails', async () => {
    const fixture = TestBed.createComponent(OnboardingPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    restore$.error(new Error('refresh failed'));

    expect(trackStart).not.toHaveBeenCalled();
  });
});
