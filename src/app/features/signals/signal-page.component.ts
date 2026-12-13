import { afterNextRender, ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRoute } from '@angular/router';
import { APP_CONFIG } from '../../core/config/app-config';
import { ProtectContent, PublicSignal } from '../../core/models/api.models';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { FrontendApiService } from '../../core/api/frontend-api.service';
import { HeaderComponent } from '../../shared/layout/header/header.component';
import { FooterComponent } from '../../shared/layout/footer/footer.component';
import { formatDisplayDate } from '../../shared/utils/display-date';

@Component({
  selector: 'app-signal-page',
  imports: [HeaderComponent, FooterComponent],
  templateUrl: './signal-page.component.html',
  styleUrl: './signal-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignalPageComponent {
  readonly auth = inject(AuthSessionService);
  private readonly api = inject(FrontendApiService);
  readonly signal = inject(ActivatedRoute).snapshot.data['signal'] as PublicSignal;
  private readonly articleId = this.signal.articleId ?? this.signal.id;
  readonly pending = signal(false);
  readonly saved = signal(!!this.signal.saved);
  readonly saveConfirmed = signal(false);
  readonly feedback = signal<'useful' | 'not_useful' | null>(this.signal.feedback ?? null);
  readonly detailSummary = this.signal.longSummary ?? this.signal.summary ?? '';
  readonly detailHeadline = this.signal.displayHeadline?.trim()
    ? this.signal.displayHeadline.trim()
    : this.signal.title;
  readonly affectedTechnology = this.signal.affectedTechnology?.trim()
    ? this.signal.affectedTechnology.trim()
    : null;
  readonly technologyNames = dedupeLabels([
    this.affectedTechnology,
    ...this.signal.technologies.map((item) => item.name),
  ]);
  readonly interestNames = dedupeLabels(this.signal.interests.map((item) => item.name));
  readonly publishedDate = formatDisplayDate(this.signal.publishedAt);
  readonly summaryParagraphs = splitParagraphs(this.detailSummary);
  readonly protectContent = normalizeProtectContent(this.signal.protectContent);
  constructor() {
    afterNextRender(() => {
      window.scrollTo(0, 0);
      this.auth.restore().subscribe({
        next: (user) => {
          if (user) this.hydrateActionState();
        },
      });
    });
    const title = inject(Title),
      meta = inject(Meta);
    title.setTitle(`${this.detailHeadline} — Personal Tech Radar`);
    const description = (
      this.detailSummary || 'A public engineering signal from Personal Tech Radar'
    ).slice(0, 160);
    meta.updateTag({ name: 'description', content: description });
    meta.updateTag({ property: 'og:title', content: this.detailHeadline });
    meta.updateTag({ property: 'og:description', content: description });
    meta.updateTag({ property: 'og:type', content: 'article' });
    meta.updateTag({
      property: 'og:url',
      content: `${APP_CONFIG.siteUrl}/signals/${this.signal.id}`,
    });
  }
  private hydrateActionState(): void {
    this.api.radar().subscribe({
      next: (feed) => {
        const item = (feed.days ?? [])
          .flatMap((day) => day.articles)
          .find((candidate) => candidate.articleId === this.articleId);
        if (!item) return;
        this.saved.set(!!item.saved);
        this.feedback.set(item.feedback ?? null);
      },
    });
  }
  sourceName(): string {
    const s = this.signal.source as { name?: string } | string | null;
    return typeof s === 'string' ? s : (s?.name ?? 'Independent source');
  }
  toggleSave(): void {
    if (this.pending()) return;
    this.pending.set(true);
    const request = this.saved() ? this.api.unsave(this.articleId) : this.api.save(this.articleId);
    const wasSaved = this.saved();
    request.subscribe({
      next: () => {
        this.saved.update((value) => !value);
        this.saveConfirmed.set(!wasSaved);
        this.pending.set(false);
      },
      error: () => this.pending.set(false),
    });
  }
  saveLabel(): string {
    if (this.pending()) return this.saved() ? 'Removing…' : 'Saving…';
    if (this.saveConfirmed()) return 'Saved successfully';
    return this.saved() ? 'Remove from saved' : 'Save for later';
  }
  setFeedback(value: 'useful' | 'not_useful'): void {
    if (this.pending()) return;
    this.pending.set(true);
    this.api.feedback(this.articleId, value).subscribe({
      next: () => {
        this.feedback.set(value);
        this.pending.set(false);
      },
      error: () => this.pending.set(false),
    });
  }
}

function splitParagraphs(value: string): string[] {
  return value
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean);
}

function dedupeLabels(values: (string | null | undefined)[]): string[] {
  const seen = new Set<string>();
  return values.flatMap((value) => {
    const label = value?.trim();
    if (!label) return [];
    const key = label.toLocaleLowerCase();
    if (seen.has(key)) return [];
    seen.add(key);
    return [label];
  });
}

function normalizeProtectContent(value: PublicSignal['protectContent']): ProtectContent | null {
  if (!value) return null;
  return {
    summary: typeof value.summary === 'string' ? value.summary.trim() : '',
    evidence: Array.isArray(value.evidence)
      ? value.evidence.filter(
          (item): item is string => typeof item === 'string' && item.trim().length > 0,
        )
      : [],
    actions: Array.isArray(value.actions)
      ? value.actions.filter(
          (item): item is string => typeof item === 'string' && item.trim().length > 0,
        )
      : [],
  };
}
