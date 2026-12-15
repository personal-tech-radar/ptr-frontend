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
  affectedTechnology: 'Dokploy',
  originalUrl: 'https://example.com/article-1',
  publicRedirectUrl: '/go/articles/article-1',
  source: { name: 'Source' },
  publishedAt: '2026-08-14T12:00:00Z',
  summary: 'Summary',
  longSummary: 'First paragraph.\n\nSecond paragraph.',
  whyItMatters: 'Teams should review this change before upgrading.',
  protectContent: {
    summary: 'A grounded protect summary.',
    evidence: ['Observed evidence'],
    actions: ['Review the affected dependency'],
  },
  technologies: [
    { id: 'technology-1', name: ' dokploy ' },
    { id: 'technology-2', name: 'Redis' },
  ],
  interests: [
    { id: 'interest-1', name: 'Security' },
    { id: 'interest-2', name: ' security ' },
  ],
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
    expect(element.querySelector('.metadata-date')?.textContent?.trim()).toBe('2026.08.14');
    expect(element.querySelector('.metadata-taxonomy')?.textContent).toContain(
      'Technologies: Dokploy · Redis',
    );
    expect(element.querySelectorAll('.metadata-taxonomy').item(1)?.textContent).toContain(
      'Interests: Security',
    );
    expect(element.querySelector('.metadata')?.textContent).not.toContain('Dokploy · dokploy');
    expect(element.querySelector('.summary h2')).toBeNull();
    expect(element.querySelectorAll('.summary p')).toHaveLength(2);
    expect(element.querySelector('.why-it-matters h2')?.textContent).toBe('Why it matters');
    expect(element.querySelector('.why-it-matters p')?.textContent).toContain(
      'Teams should review this change',
    );
    expect(element.querySelector('.summary')?.nextElementSibling).toBe(
      element.querySelector('.why-it-matters'),
    );
    expect(element.querySelector('.protect-content ul')?.textContent).toContain(
      'Observed evidence',
    );
    expect(element.querySelector('.protect-summary')?.textContent).toContain(
      'A grounded protect summary.',
    );
    expect(element.querySelector('.protect-content')?.textContent).toContain('What to do');
    expect(element.querySelector('.protect-content')?.textContent).not.toContain(
      'Protect guidance',
    );
    expect(element.querySelector('.protect-content')?.textContent).not.toContain(
      'What is happening',
    );
    expect(element.querySelector('.protect-content')?.textContent).not.toContain(
      'Recommended actions',
    );
    expect(element.querySelector('.protect-content')?.innerHTML).not.toContain('<script');
    const origin = element.querySelector<HTMLAnchorElement>('.origin');
    expect(origin?.querySelector('.section-label')?.textContent?.trim()).toBe('Go to the origin');
    expect(origin?.querySelector('h2')?.textContent).toBe('A human-readable signal headline');
    expect(origin?.querySelector('p')?.textContent).toBe('Summary');
    expect(origin?.querySelector('span')?.textContent?.trim()).toBe('Source →');
    expect(origin?.getAttribute('href')).toBe('/go/articles/article-1');
    expect(origin?.getAttribute('target')).toBe('_blank');
    expect(origin?.getAttribute('rel')).toBe('noopener noreferrer');

    const whyHeading = element.querySelector<HTMLElement>('.why-it-matters h2');
    const protectHeading = element.querySelector<HTMLElement>('.protect-content h3');
    expect(whyHeading).not.toBeNull();
    expect(protectHeading).not.toBeNull();
    expect(getComputedStyle(whyHeading!).fontSize).toBe(getComputedStyle(protectHeading!).fontSize);
    expect(getComputedStyle(whyHeading!).fontWeight).toBe(
      getComputedStyle(protectHeading!).fontWeight,
    );
    expect(getComputedStyle(whyHeading!).marginBottom).toBe(
      getComputedStyle(protectHeading!).marginBottom,
    );
    expect(getComputedStyle(whyHeading!).color).toBe(getComputedStyle(protectHeading!).color);
  });

  it('renders Markdown summary headings and lists as safe semantic blocks', async () => {
    const markdownSignal: PublicSignal = {
      ...signal,
      longSummary:
        'A plain paragraph with <script>alert("unsafe")</script>.\n\n### Planning smaller builds safely\n\n- Keep the build focused\n- Measure the result\n\n### Testing and measured results\n\n1. Run the focused test\n2. Compare the output',
    };
    await TestBed.configureTestingModule({
      imports: [SignalPageComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { data: { signal: markdownSignal } } } },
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
    const summary = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.summary')!;

    expect(summary.querySelectorAll('h2')).toHaveLength(2);
    expect(summary.querySelector('h2')?.textContent).toBe('Planning smaller builds safely');
    expect(summary.querySelectorAll('ul li')).toHaveLength(2);
    expect(summary.querySelectorAll('ol li')).toHaveLength(2);
    expect(summary.textContent).not.toContain('###');
    expect(summary.querySelector('p')?.textContent).toContain('<script>alert("unsafe")</script>');
    expect(summary.querySelector('script')).toBeNull();
  });
});
