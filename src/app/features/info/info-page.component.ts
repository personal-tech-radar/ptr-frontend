import {
  ChangeDetectionStrategy,
  Component,
  SecurityContext,
  computed,
  effect,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { DomSanitizer, Meta, Title } from '@angular/platform-browser';
import { map } from 'rxjs';
import { EditorJsDocument, InfoPage } from '../../core/models/api.models';
import { HeaderComponent } from '../../shared/layout/header/header.component';
import { FooterComponent } from '../../shared/layout/footer/footer.component';
import { formatDisplayDate } from '../../shared/utils/display-date';
import { ConsentService } from '../../core/analytics/consent.service';

type RenderedInfoBlock =
  { type: 'header'; level: 2 | 3 | 4 | 5 | 6; html: string } | { type: 'paragraph'; html: string };

type ContentState = 'ready' | 'empty' | 'unavailable';

const allowedInlineTags = new Set([
  'a',
  'b',
  'br',
  'code',
  'del',
  'em',
  'i',
  'ins',
  'mark',
  's',
  'small',
  'span',
  'strong',
  'sub',
  'sup',
  'u',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isEditorJsDocument(value: unknown): value is EditorJsDocument {
  return isRecord(value) && Array.isArray(value['blocks']);
}

@Component({
  selector: 'app-info-page',
  imports: [HeaderComponent, FooterComponent],
  templateUrl: './info-page.component.html',
  styleUrl: './info-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InfoPageComponent {
  protected readonly cookiePolicyId = 'ea7c439b-ae6d-4ed6-8c31-e932eb724e49';
  protected readonly consent = inject(ConsentService);
  private readonly route = inject(ActivatedRoute);
  private readonly sanitizer = inject(DomSanitizer);
  readonly page = toSignal(this.route.data.pipe(map((data) => data['page'] as InfoPage)), {
    initialValue: this.route.snapshot.data['page'] as InfoPage,
  });
  readonly updatedDate = computed(() => formatDisplayDate(this.page().updatedAt));
  readonly blocks = computed<RenderedInfoBlock[]>(() => {
    const fullText: unknown = this.page()?.fullText;
    if (!isEditorJsDocument(fullText)) return [];

    return fullText.blocks.flatMap<RenderedInfoBlock>((candidate) => {
      const block: unknown = candidate;
      if (!isRecord(block) || !isRecord(block['data'])) return [];
      const data = block['data'];
      if (typeof data['text'] !== 'string' || !data['text'].trim()) return [];

      if (block['type'] === 'header') {
        const level = data['level'];
        if (level !== 2 && level !== 3 && level !== 4 && level !== 5 && level !== 6) return [];
        return [{ type: 'header' as const, level, html: this.sanitizeText(data['text']) }];
      }

      if (block['type'] === 'paragraph') {
        return [{ type: 'paragraph' as const, html: this.sanitizeText(data['text']) }];
      }

      return [];
    });
  });
  readonly contentState = computed<ContentState>(() => {
    const fullText: unknown = this.page()?.fullText;
    if (!isEditorJsDocument(fullText)) return 'unavailable';
    if (this.blocks().length) return 'ready';
    return fullText.blocks.length === 0 ? 'empty' : 'unavailable';
  });

  private sanitizeText(text: string): string {
    const sanitized = this.sanitizer.sanitize(SecurityContext.HTML, text) ?? '';
    return sanitized.replace(
      /<\/?([a-z][a-z0-9-]*)\b([^>]*)>/gi,
      (tag, name: string, attrs: string) => {
        const tagName = name.toLowerCase();
        const closing = tag.startsWith('</');
        if (!allowedInlineTags.has(tagName)) return '';
        if (closing || tagName !== 'a') return `<${closing ? '/' : ''}${tagName}>`;

        const hrefMatch = /\bhref\s*=\s*(["'])(.*?)\1/i.exec(attrs);
        if (!hrefMatch) return '<a>';
        const href = hrefMatch[2];
        let safeHref = '';
        try {
          const parsedUrl = new URL(href);
          if (['http:', 'https:', 'mailto:'].includes(parsedUrl.protocol)) {
            safeHref = parsedUrl.href;
          }
        } catch {
          // Relative and malformed links are not part of the info-page link contract.
        }
        return safeHref
          ? `<a href="${safeHref.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}">`
          : '<a>';
      },
    );
  }

  constructor() {
    const title = inject(Title);
    const meta = inject(Meta);
    effect(() => {
      const page = this.page();
      title.setTitle(`${page.title} — Personal Tech Radar`);
      meta.updateTag({
        name: 'description',
        content: `Read the Personal Tech Radar ${page.title}.`,
      });
    });
  }
}
