import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { EMPTY, of, Subject } from 'rxjs';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { FrontendApiService } from '../../core/api/frontend-api.service';
import { UserTaxonomy } from '../../core/models/api.models';
import { RadarPageComponent } from './radar-page.component';
import { describe, expect, it, vi } from 'vitest';

const taxonomy: UserTaxonomy = {
  technologyInterests: [
    { id: 'tech-1', kind: 'technology', name: 'TypeScript', aliases: [] },
    { id: 'interest-1', kind: 'interest', name: 'Web', aliases: [] },
  ],
  onboardingCompletedAt: '2026-01-01T00:00:00.000Z',
};

function setup(queryParams: Record<string, string>) {
  const taxonomy$ = new Subject<UserTaxonomy>();
  const api = {
    userTaxonomy: vi.fn(() => taxonomy$.asObservable()),
    radar: vi.fn(() => of({ days: [] })),
    pipelineStatistics: vi.fn(() => of(null)),
    infoPages: vi.fn(() => of([])),
  };
  const router = {
    events: EMPTY,
    navigate: vi.fn(() => Promise.resolve(true)),
    navigateByUrl: vi.fn(() => Promise.resolve(true)),
    createUrlTree: vi.fn(() => ({})),
    serializeUrl: vi.fn(() => ''),
  };

  TestBed.configureTestingModule({
    imports: [RadarPageComponent],
    providers: [
      { provide: FrontendApiService, useValue: api },
      {
        provide: AuthSessionService,
        useValue: { user: () => ({ timezone: 'UTC' }), authenticated: () => true },
      },
      { provide: Router, useValue: router },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: convertToParamMap(queryParams) } },
      },
    ],
  });
  const fixture = TestBed.createComponent(RadarPageComponent);
  fixture.detectChanges();
  return { fixture, component: fixture.componentInstance, taxonomy$, api, router };
}

describe('RadarPageComponent saved email-action behavior', () => {
  it('does one saved request when View saved wins before taxonomy resolves', async () => {
    const { fixture, component, taxonomy$, api, router } = setup({
      emailAction: 'save',
      technology: 'tech-1',
      interest: 'interest-1',
    });

    await fixture.whenStable();
    fixture.detectChanges();
    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: { emailAction: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      }),
    );
    component.showSavedFromNotice();
    taxonomy$.next(taxonomy);
    taxonomy$.complete();
    await fixture.whenStable();

    expect(api.radar).toHaveBeenCalledTimes(1);
    expect(api.radar).toHaveBeenCalledWith({ saved: true });
    fixture.destroy();
  });

  it('switches back to the normal feed when Saved is left before taxonomy resolves', async () => {
    const { fixture, component, taxonomy$, api } = setup({ emailAction: 'save' });

    await fixture.whenStable();
    fixture.detectChanges();
    component.showSavedFromNotice();
    component.toggleSavedOnly();
    taxonomy$.next(taxonomy);
    taxonomy$.complete();
    await fixture.whenStable();

    expect(api.radar).toHaveBeenCalledTimes(2);
    expect(api.radar).toHaveBeenNthCalledWith(1, { saved: true });
    expect(api.radar).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ technology: ['tech-1'], interest: ['interest-1'] }),
    );
    fixture.destroy();
  });

  it('loads direct saved URLs once after delayed taxonomy resolves', async () => {
    const { fixture, taxonomy$, api } = setup({ saved: '1' });

    await fixture.whenStable();
    fixture.detectChanges();
    taxonomy$.next(taxonomy);
    taxonomy$.complete();
    await fixture.whenStable();

    expect(api.radar).toHaveBeenCalledTimes(1);
    expect(api.radar).toHaveBeenCalledWith({ saved: true });
    fixture.destroy();
  });
});
