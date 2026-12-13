import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Data, provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { FrontendApiService } from '../../core/api/frontend-api.service';
import { InfoPage } from '../../core/models/api.models';
import { InfoPageComponent } from './info-page.component';

const legalPage: InfoPage = {
  id: 'legal',
  title: 'Legal Notice',
  fullText: {
    time: 1700000000000,
    blocks: [{ id: 'intro', type: 'paragraph', data: { text: 'Legal content' } }],
    version: '2.x',
  },
  isActive: true,
  createdAt: '2026-08-01T00:00:00Z',
  updatedAt: '2026-08-01T00:00:00Z',
};

const privacyPage: InfoPage = {
  ...legalPage,
  id: 'privacy',
  title: 'Privacy Policy',
  fullText: {
    time: 1700000000000,
    blocks: [{ id: 'privacy', type: 'paragraph', data: { text: 'Privacy content' } }],
    version: '2.x',
  },
  updatedAt: '2026-08-02T00:00:00Z',
};

async function createPage(data: BehaviorSubject<Data>, initialPage: InfoPage) {
  await TestBed.configureTestingModule({
    imports: [InfoPageComponent],
    providers: [
      provideHttpClient(),
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: { data, snapshot: { data: { page: initialPage } } },
      },
      {
        provide: FrontendApiService,
        useValue: { infoPages: () => of([]) },
      },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(InfoPageComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

describe('InfoPageComponent', () => {
  it('updates content and metadata when navigating between info pages', async () => {
    const data = new BehaviorSubject<Data>({ page: legalPage });
    const fixture = await createPage(data, legalPage);
    expect((fixture.nativeElement as HTMLElement).querySelector('h1')?.textContent).toContain(
      'Legal Notice',
    );

    data.next({ page: privacyPage });
    await fixture.whenStable();
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('h1')?.textContent).toContain('Privacy Policy');
    expect(element.querySelector('.updated')?.textContent).toContain('2026.08.02');
    expect(element.querySelector('article')?.textContent).toContain('Privacy content');
    expect(TestBed.inject(Title).getTitle()).toBe('Privacy Policy — Personal Tech Radar');
  });

  it('renders Editor.js OutputData headers, paragraphs, inline formatting, and links', async () => {
    const page: InfoPage = {
      ...legalPage,
      fullText: {
        time: 1700000000000,
        blocks: [
          { id: 'heading', type: 'header', data: { text: 'Section <em>one</em>', level: 3 } },
          {
            id: 'copy',
            type: 'paragraph',
            data: {
              text: 'Read <strong>carefully</strong> and <a href="https://example.com">follow this link</a>, <a href="http://example.com">use HTTP</a>, or <a href="mailto:hello@example.com">send mail</a>.',
            },
          },
          { type: 'header', data: { text: 'Section four', level: 4 } },
          { type: 'header', data: { text: 'Section five', level: 5 } },
          { type: 'header', data: { text: 'Final section', level: 6 } },
        ],
        version: '2.x',
      },
    };
    const fixture = await createPage(new BehaviorSubject<Data>({ page }), page);
    const element = fixture.nativeElement as HTMLElement;
    const article = element.querySelector('article')!;
    expect(element.querySelector('h3 em')?.textContent).toBe('one');
    expect(element.querySelector('h4')?.textContent).toBe('Section four');
    expect(element.querySelector('h5')?.textContent).toBe('Section five');
    expect(element.querySelector('h6')?.textContent).toBe('Final section');
    expect([...article.children].map((child) => child.tagName)).toEqual([
      'H3',
      'P',
      'H4',
      'H5',
      'H6',
    ]);
    expect(article.querySelector('p strong')?.textContent).toBe('carefully');
    expect([...article.querySelectorAll('a')].map((link) => link.getAttribute('href'))).toEqual([
      'https://example.com/',
      'http://example.com/',
      'mailto:hello@example.com',
    ]);
    expect(article.querySelector('a')?.getAttribute('target')).toBeNull();
  });

  it('sanitizes unsafe tags, attributes, and link protocols', async () => {
    const page: InfoPage = {
      ...legalPage,
      fullText: {
        blocks: [
          {
            type: 'paragraph',
            data: {
              text: '<script>alert(1)</script><img src=x onerror="alert(1)"><strong>safe</strong> <a href="javascript:alert(1)">bad link</a> <a href="ftp://example.com">ftp link</a>',
            },
          },
        ],
      },
    };
    const fixture = await createPage(new BehaviorSubject<Data>({ page }), page);
    const article = (fixture.nativeElement as HTMLElement).querySelector('article')!;
    expect(article.querySelector('strong')?.textContent).toBe('safe');
    expect(article.querySelector('script, img, [onerror]')).toBeNull();
    expect(article.textContent).not.toContain('alert(1)');
    expect(article.querySelector('a[href^="javascript:"], a[href^="ftp:"]')).toBeNull();
    expect(article.textContent).toContain('bad link');
    expect(article.textContent).toContain('ftp link');
  });

  it('shows a clear empty state for an empty Editor.js document', async () => {
    const page = { ...legalPage, fullText: { time: 1700000000000, blocks: [], version: '2.x' } };
    const fixture = await createPage(new BehaviorSubject<Data>({ page }), page);
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.content-message')?.textContent,
    ).toContain('no content yet');
  });

  it('shows a safe unavailable state for unsupported or malformed blocks', async () => {
    const unsupportedPage = {
      ...legalPage,
      fullText: { blocks: [{ type: 'image', data: { file: 'secret' } }] },
    } as unknown as InfoPage;
    const data = new BehaviorSubject<Data>({ page: unsupportedPage });
    const fixture = await createPage(data, unsupportedPage);
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.content-message')?.textContent).toContain('unavailable');
    expect(element.querySelector('article')?.textContent).not.toContain('secret');

    const malformedPage = { ...legalPage, fullText: '{"blocks":[]}' } as unknown as InfoPage;
    data.next({ page: malformedPage });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(element.querySelector('.content-message')?.textContent).toContain('unavailable');
  });
});
