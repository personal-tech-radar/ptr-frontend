import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { provideRouter } from '@angular/router';
import { of, Subject } from 'rxjs';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { FrontendApiService } from '../../core/api/frontend-api.service';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { PipelineStatistics, SignalItem, TaxonomyItem } from '../../core/models/api.models';
import { HomePageComponent } from './home-page.component';

const stats: PipelineStatistics = {
  period: 'Last 24h',
  activeSources: 1,
  articlesCollected: 2,
  articlesAnalyzed: 2,
  selectedForRadar: 2,
};

function item(id: string, direction: 'discover' | 'protect'): SignalItem {
  return {
    articleId: id,
    title: id,
    url: `/signals/${id}`,
    sourceName: 'Test',
    publishedAt: '2026-12-16',
    shortSummary: id,
    direction,
  };
}

function taxonomy(id: string, kind: 'technology' | 'interest'): TaxonomyItem {
  return { id, kind, name: id, aliases: [] };
}

describe('HomePageComponent guest Radar', () => {
  let api: {
    publicTaxonomy: ReturnType<typeof vi.fn>;
    preview: ReturnType<typeof vi.fn>;
    infoPages: ReturnType<typeof vi.fn>;
  };
  let fixture: ComponentFixture<HomePageComponent>;
  let component: HomePageComponent;

  beforeEach(() => {
    api = {
      publicTaxonomy: vi.fn((kind: 'technology' | 'interest', page = 1) =>
        of(
          (() => {
            const currentPage = typeof page === 'number' ? page : 1;
            return {
              data: [taxonomy(`${kind}-${currentPage}`, kind)],
              meta: { page: currentPage, totalPages: 2, total: 2, limit: 1 },
            };
          })(),
        ),
      ),
      preview: vi.fn(() =>
        of({ data: [item('discover-1', 'discover'), item('protect-1', 'protect')], meta: stats }),
      ),
      infoPages: vi.fn(() => of({ data: [] })),
    };
    TestBed.configureTestingModule({
      imports: [HomePageComponent],
      providers: [
        provideRouter([]),
        { provide: FrontendApiService, useValue: api },
        { provide: AuthSessionService, useValue: { authenticated: () => false } },
      ],
    });
  });

  function create(): void {
    fixture = TestBed.createComponent(HomePageComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('dispatches POST preview with the complete catalog and renders both directions', () => {
    create();
    const element = fixture.nativeElement as HTMLElement;
    expect(api.preview).toHaveBeenCalledWith({
      technologyInterestIds: ['technology-1', 'technology-2', 'interest-1', 'interest-2'],
      latestAvailableDay: true,
    });
    expect(component.statistics()).toEqual(stats);
    expect(element.querySelectorAll('app-signal-card')).toHaveLength(2);
    expect(element.textContent).toContain('discover');
    expect(element.textContent).toContain('protect');
  });

  it('uses the server-selected latest day without inventing a current-day label', () => {
    api.preview.mockReturnValue(of({ data: [], meta: stats, selectedDate: '2026-01-03' }));
    create();

    expect(component.selectedDate()).toBe('2026-01-03');
    expect(component.dates()).toContain('2026-01-03');
    const selectedIndex = component.dates().indexOf('2026-01-03');
    expect(component.timelineLabels()[selectedIndex]).toBe('Sat 03');
  });

  it('keeps manual date navigation out of latest-day mode', () => {
    create();
    const manualIndex = component.dates().length - 2;
    component.selectDate(manualIndex);

    expect(api.preview).toHaveBeenLastCalledWith({
      technologyInterestIds: ['technology-1', 'technology-2', 'interest-1', 'interest-2'],
      dateFrom: component.selectedDate(),
      dateTo: component.selectedDate(),
    });
  });

  it('sends an exact explicit request when an older returned day is selected', () => {
    api.preview
      .mockReturnValueOnce(of({ data: [], meta: stats, selectedDate: '2026-01-03' }))
      .mockReturnValue(of({ data: [], meta: stats }));
    create();

    const oldIndex = component.dates().indexOf('2026-01-03');
    component.selectDate(oldIndex);

    expect(api.preview).toHaveBeenLastCalledWith({
      technologyInterestIds: ['technology-1', 'technology-2', 'interest-1', 'interest-2'],
      dateFrom: '2026-01-03',
      dateTo: '2026-01-03',
    });
  });

  it('keeps the group header behavior unchanged', () => {
    create();
    component.toggleAll('technology');
    expect(component.selectedTechnologyIds()).toEqual([]);
  });

  it('reduces an all-selected group to the tapped item, then to none', () => {
    create();
    component.toggleFilter({ kind: 'technology', id: 'technology-1' });
    expect(component.selectedTechnologyIds()).toEqual(['technology-1']);
    component.toggleFilter({ kind: 'technology', id: 'technology-1' });
    expect(component.selectedTechnologyIds()).toEqual([]);
  });

  it('includes taxonomy page two and renders 30 Discover plus one Protect item', () => {
    api.preview.mockReturnValue(
      of({
        data: [
          ...Array.from({ length: 30 }, (_, i) => item(`d-${i}`, 'discover')),
          item('p-1', 'protect'),
        ],
        meta: stats,
      }),
    );
    create();
    const element = fixture.nativeElement as HTMLElement;
    expect(component.technologies()).toHaveLength(2);
    expect(component.interests()).toHaveLength(2);
    expect(element.querySelectorAll('app-signal-card')).toHaveLength(31);
  });

  it('fails closed on malformed pagination instead of clipping the catalog', () => {
    api.publicTaxonomy.mockImplementation((kind: 'technology' | 'interest', page = 1) =>
      page === 1
        ? of({ data: [taxonomy(`${kind}-1`, kind)], meta: { page: 1, totalPages: 2 } })
        : of({ data: [], meta: { page: 1, totalPages: 2 } }),
    );
    create();
    expect(api.preview).not.toHaveBeenCalled();
    expect(component.error()).toContain('catalog');
  });

  it('accepts an empty taxonomy catalog with page one and zero total pages', () => {
    api.publicTaxonomy.mockReturnValue(
      of({ data: [], meta: { page: 1, totalPages: 0, total: 0, limit: 100 } }),
    );
    create();
    expect(component.error()).toBe('');
    expect(component.technologies()).toEqual([]);
    expect(component.interests()).toEqual([]);
    expect(api.preview).not.toHaveBeenCalled();
  });

  it('rejects a first taxonomy response that does not start at page one', () => {
    api.publicTaxonomy.mockReturnValue(
      of({ data: [taxonomy('technology-2', 'technology')], meta: { page: 2, totalPages: 2 } }),
    );
    create();
    expect(component.error()).toContain('catalog');
    expect(api.preview).not.toHaveBeenCalled();
  });

  it('distinguishes a valid empty response from a 503', () => {
    api.preview.mockReturnValueOnce(of({ data: [], meta: stats }));
    create();
    const element = fixture.nativeElement as HTMLElement;
    expect(component.error()).toBe('');
    expect(element.textContent).toContain('No Discover signals');

    const second = new Subject<{ data: SignalItem[]; meta: PipelineStatistics }>();
    api.preview.mockReturnValue(second.asObservable());
    component.toggleFilter({ kind: 'technology', id: 'technology-1' });
    second.error(new HttpErrorResponse({ status: 503 }));
    expect(component.error()).toContain('temporarily unavailable');
  });

  it('cancels the prior preview request when filters change and keeps guest actions absent', () => {
    const first = new Subject<{ data: SignalItem[]; meta: PipelineStatistics }>();
    const second = new Subject<{ data: SignalItem[]; meta: PipelineStatistics }>();
    api.preview
      .mockReturnValueOnce(first.asObservable())
      .mockReturnValueOnce(second.asObservable());
    create();
    expect(first.observed).toBe(true);
    component.toggleFilter({ kind: 'technology', id: 'technology-1' });
    expect(first.observed).toBe(false);
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.signal-row .actions')).toBeNull();
  });

  it('preserves authenticated subscription navigation', () => {
    TestBed.overrideProvider(AuthSessionService, { useValue: { authenticated: () => true } });
    create();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    component.subscribe('user@example.com');
    expect(navigate).toHaveBeenCalledWith(['/radar']);
  });
});
