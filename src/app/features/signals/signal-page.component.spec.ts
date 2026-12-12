import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { FrontendApiService } from '../../core/api/frontend-api.service';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { PublicSignal } from '../../core/models/api.models';
import { SignalPageComponent } from './signal-page.component';

const signal: PublicSignal = {
  id: 'article-1',
  title: 'Signal title',
  displayHeadline: 'A human-readable signal headline',
  affectedTechnology: 'Angular',
  originalUrl: 'https://example.com/article-1',
  publicRedirectUrl: '/go/articles/article-1',
  source: { name: 'Source' },
  publishedAt: '2026-08-14T12:00:00Z',
  summary: 'Summary',
  longSummary: 'First paragraph.\n\nSecond paragraph.',
  protectContent: {
    summary: 'A grounded protect summary.',
    evidence: ['Observed evidence'],
    actions: ['Review the affected dependency'],
  },
  technologies: [],
  interests: [],
};

describe('SignalPageComponent', () => {
  it('hydrates saved and feedback state after restoring an authenticated session', async () => {
    const api = {
      infoPages: vi.fn(() => of([])),
      radar: vi.fn(() =>
        of({
          days: [
            {
              date: '2026-08-14',
              articles: [
                {
                  articleId: 'article-1',
                  title: signal.title,
                  url: signal.publicRedirectUrl,
                  sourceName: 'Source',
                  publishedAt: signal.publishedAt!,
                  shortSummary: signal.summary!,
                  saved: true,
                  feedback: 'useful' as const,
                },
              ],
            },
          ],
        }),
      ),
    };
    const auth = { authenticated: vi.fn(() => true), restore: vi.fn(() => of({ id: 'user-1' })) };

    await TestBed.configureTestingModule({
      imports: [SignalPageComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { data: { signal } } } },
        { provide: FrontendApiService, useValue: api },
        { provide: AuthSessionService, useValue: auth },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(SignalPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(api.radar).toHaveBeenCalledOnce();
    expect(fixture.componentInstance.saved()).toBe(true);
    expect(fixture.componentInstance.feedback()).toBe('useful');
  });

  it('renders the grounded headline, paragraphs, and Protect guidance semantically', async () => {
    await TestBed.configureTestingModule({
      imports: [SignalPageComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { data: { signal } } } },
        {
          provide: FrontendApiService,
          useValue: { infoPages: vi.fn(() => of([])), radar: vi.fn(() => of({ days: [] })) },
        },
        {
          provide: AuthSessionService,
          useValue: { authenticated: vi.fn(() => false), restore: vi.fn(() => of(null)) },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(SignalPageComponent);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('h1')?.textContent).toContain('A human-readable signal headline');
    expect(element.querySelectorAll('.summary p')).toHaveLength(2);
    expect(element.querySelector('.protect-content ul')?.textContent).toContain(
      'Observed evidence',
    );
    expect(element.querySelector('.protect-content')?.innerHTML).not.toContain('<script');
  });
});
