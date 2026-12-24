import { isPlatformBrowser } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  PLATFORM_ID,
  signal,
} from '@angular/core';
import { ActivatedRoute, NavigationStart, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FrontendApiService } from '../../core/api/frontend-api.service';
import { PipelineStatistics, PublicFilterOption, SignalItem } from '../../core/models/api.models';
import { auditTime, catchError, forkJoin, fromEvent, interval, merge, of } from 'rxjs';
import { RadarFeedComponent } from '../../shared/components/radar-feed/radar-feed.component';
import { RadarFiltersComponent } from '../../shared/components/radar-filters/radar-filters.component';
import {
  DateNavigationComponent,
  buildRecentDateLabels,
  buildRecentDates,
} from '../../shared/components/date-navigation/date-navigation.component';
import { FooterComponent } from '../../shared/layout/footer/footer.component';
import { HeaderComponent } from '../../shared/layout/header/header.component';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { EmailActionNoticeService } from '../../core/notice/email-action-notice.service';
import { EmailActionNoticeComponent } from '../../shared/layout/email-action-notice/email-action-notice.component';
import {
  hasRadarFilters,
  shouldLoadRestoredRadarState,
  shouldRefreshRadarToday,
  shouldRefreshRadarDate,
  toggleFilterSelection,
} from './radar-date-state';

@Component({
  selector: 'app-radar-page',
  imports: [
    RadarFeedComponent,
    RadarFiltersComponent,
    DateNavigationComponent,
    HeaderComponent,
    FooterComponent,
    EmailActionNoticeComponent,
  ],
  templateUrl: './radar-page.component.html',
  styleUrl: './radar-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RadarPageComponent {
  private readonly api = inject(FrontendApiService);
  private readonly auth = inject(AuthSessionService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly emailActionNotice = inject(EmailActionNoticeService);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly signals = signal<SignalItem[]>([]);
  readonly pending = signal<string | null>(null);
  readonly technologyOptions = signal<PublicFilterOption[]>([]);
  readonly interestOptions = signal<PublicFilterOption[]>([]);
  readonly selectedTechnologyIds = signal<string[]>([]);
  readonly selectedInterestIds = signal<string[]>([]);
  readonly savedOnly = signal(false);
  readonly statistics = signal<PipelineStatistics | null>(null);
  readonly saveConfirmations = signal<string[]>([]);
  private readonly autoFollowToday = signal(true);
  readonly dates = signal(buildRecentDates());
  readonly timeZone = signal('UTC');
  readonly selectedDate = signal(this.dates()[this.dates().length - 1]);
  readonly timelineLabels = computed(() =>
    buildRecentDateLabels(new Date(), this.dates().length, this.timeZone()),
  );
  private scrollToRestore: number | null = null;
  private restoringScroll = false;
  private restoredUrlState = false;
  private radarRequestId = 0;
  constructor() {
    this.destroyRef.onDestroy(() => this.emailActionNotice.dismiss());
    const browser = isPlatformBrowser(inject(PLATFORM_ID));
    afterNextRender(() => {
      if (browser) {
        this.timeZone.set(
          this.auth.user()?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC',
        );
        this.dates.set(buildRecentDates(new Date(), 7, this.timeZone()));
        this.restoreUrlState();
        this.initialize();
        this.startTodayRefresh();
        fromEvent(window, 'scroll')
          .pipe(auditTime(100), takeUntilDestroyed(this.destroyRef))
          .subscribe(() => this.persistScrollToUrl());
        this.router.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((event) => {
          if (event instanceof NavigationStart && !event.url.startsWith('/radar'))
            this.persistScrollToUrl();
        });
      }
    });
  }
  private restoreUrlState(): void {
    const params = this.route.snapshot.queryParamMap;
    const emailAction = params.get('emailAction');
    if (this.emailActionNotice.capture(emailAction)) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { emailAction: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
    if (!params.keys.some((key) => key !== 'scroll' && key !== 'emailAction')) {
      this.selectedDate.set(this.dates()[this.dates().length - 1]);
      return;
    }
    this.restoredUrlState = true;
    const date = params.get('date');
    if (date && this.dates().includes(date)) {
      this.selectedDate.set(date);
    }
    const technology = params.get('technology');
    const interest = params.get('interest');
    if (technology !== null)
      this.selectedTechnologyIds.set(technology ? technology.split(',') : []);
    if (interest !== null) this.selectedInterestIds.set(interest ? interest.split(',') : []);
    this.savedOnly.set(params.get('saved') === '1');
    if (this.savedOnly()) this.autoFollowToday.set(false);
    this.autoFollowToday.set(params.get('follow') === '1');
    const scroll = Number(params.get('scroll') ?? 0);
    this.scrollToRestore = Number.isFinite(scroll) ? Math.max(0, scroll) : 0;
    this.restoringScroll = this.scrollToRestore > 0;
  }
  private updateUrlState(scroll = this.scrollToRestore ?? 0): void {
    const queryParams = {
      date: this.selectedDate(),
      technology: this.selectedTechnologyIds().join(',') || null,
      interest: this.selectedInterestIds().join(',') || null,
      saved: this.savedOnly() ? '1' : null,
      follow: this.autoFollowToday() ? '1' : null,
      scroll: scroll > 0 ? String(Math.round(scroll)) : null,
    };
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      replaceUrl: true,
    });
  }
  private persistScrollToUrl(): void {
    if (typeof window === 'undefined' || this.restoringScroll) return;
    const url = new URL(window.location.href);
    url.searchParams.set('scroll', String(Math.round(window.scrollY)));
    window.history.replaceState(window.history.state, '', url);
  }
  private restoreScrollAfterRender(): void {
    if (this.scrollToRestore === null || typeof window === 'undefined') return;
    const scrollY = this.scrollToRestore;
    this.scrollToRestore = null;
    let attempts = 0;
    const restore = () => {
      window.scrollTo(0, scrollY);
      attempts += 1;
      if (attempts < 8 && Math.abs(window.scrollY - scrollY) > 1) {
        requestAnimationFrame(restore);
      } else {
        setTimeout(() => (this.restoringScroll = false), 150);
      }
    };
    requestAnimationFrame(restore);
  }
  initialize(): void {
    forkJoin({
      taxonomy: this.api.userTaxonomy(),
    }).subscribe({
      next: ({ taxonomy }) => {
        const technologies = taxonomy.technologyInterests.filter(
          (item) => item.kind === 'technology',
        );
        const interests = taxonomy.technologyInterests.filter((item) => item.kind === 'interest');
        this.technologyOptions.set(technologies.map(({ id, name }) => ({ id, name })));
        this.interestOptions.set(interests.map(({ id, name }) => ({ id, name })));
        if (!this.restoredUrlState) {
          this.selectedTechnologyIds.set(technologies.map((item) => item.id));
          this.selectedInterestIds.set(interests.map((item) => item.id));
        }
        if (this.savedOnly()) {
          if (this.radarRequestId === 0) this.load();
          return;
        }
        if (
          shouldLoadRestoredRadarState(
            this.restoredUrlState,
            this.autoFollowToday(),
            this.savedOnly(),
          )
        )
          this.load();
        else this.loadInitialWeek();
      },
      error: () => {
        if (this.savedOnly() && this.radarRequestId > 0) return;
        this.load();
      },
    });
  }
  private loadInitialWeek(): void {
    const requestId = ++this.radarRequestId;
    if (
      !hasRadarFilters(this.selectedTechnologyIds(), this.selectedInterestIds(), this.savedOnly())
    ) {
      this.signals.set([]);
      this.error.set('');
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    const dates = this.dates();
    this.api
      .radar({
        technology: this.selectedTechnologyIds(),
        interest: this.selectedInterestIds(),
        dateFrom: dates[0],
        dateTo: dates[dates.length - 1],
      })
      .subscribe({
        next: (feed) => {
          if (requestId !== this.radarRequestId) return;
          const availableDates = new Set(
            (feed.days ?? []).filter((day) => day.articles.length).map((day) => day.date),
          );
          const latest = [...dates].reverse().find((date) => availableDates.has(date));
          if (latest) this.selectedDate.set(latest);
          this.signals.set(
            (feed.days ?? []).find((day) => day.date === (latest ?? this.selectedDate()))
              ?.articles ?? [],
          );
          this.updateUrlState(this.scrollToRestore ?? 0);
          this.loading.set(false);
          this.restoreScrollAfterRender();
          this.loadStatistics();
        },
        error: () => {
          if (requestId !== this.radarRequestId) return;
          this.error.set('Your radar could not be loaded. Try again shortly.');
          this.loading.set(false);
        },
      });
  }
  load(): void {
    const requestId = ++this.radarRequestId;
    if (
      !hasRadarFilters(this.selectedTechnologyIds(), this.selectedInterestIds(), this.savedOnly())
    ) {
      this.signals.set([]);
      this.error.set('');
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    this.error.set('');
    forkJoin({
      feed: this.api.radar(
        this.savedOnly()
          ? { saved: true }
          : {
              technology: this.selectedTechnologyIds(),
              interest: this.selectedInterestIds(),
              dateFrom: this.selectedDate(),
              dateTo: this.selectedDate(),
            },
      ),
      statistics: this.statistics()
        ? of(this.statistics())
        : this.api.pipelineStatistics().pipe(catchError(() => of(null))),
    }).subscribe({
      next: ({ feed, statistics }) => {
        if (requestId !== this.radarRequestId) return;
        this.signals.set((feed.days ?? []).flatMap((d) => d.articles));
        this.statistics.set(statistics);
        this.loading.set(false);
        this.restoreScrollAfterRender();
      },
      error: () => {
        if (requestId !== this.radarRequestId) return;
        this.error.set('Your radar could not be loaded. Try again shortly.');
        this.loading.set(false);
      },
    });
  }
  private loadStatistics(): void {
    if (!this.statistics())
      this.api
        .pipelineStatistics()
        .pipe(catchError(() => of(null)))
        .subscribe((stats) => this.statistics.set(stats));
  }
  private reloadAfterFilterChange(): void {
    if (this.autoFollowToday()) {
      this.loadInitialWeek();
      return;
    }
    this.load();
  }
  private startTodayRefresh(): void {
    merge(fromEvent(document, 'visibilitychange'), interval(300_000))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (document.visibilityState === 'visible') this.refreshToday();
      });
  }
  private refreshToday(): void {
    if (
      !shouldRefreshRadarToday(this.autoFollowToday(), this.savedOnly()) ||
      !hasRadarFilters(this.selectedTechnologyIds(), this.selectedInterestIds(), this.savedOnly())
    )
      return;
    const requestId = ++this.radarRequestId;
    const today = buildRecentDates(new Date(), 1, this.timeZone())[0];
    this.api
      .radar({
        technology: this.selectedTechnologyIds(),
        interest: this.selectedInterestIds(),
        dateFrom: today,
        dateTo: today,
      })
      .subscribe({
        next: (feed) => {
          if (requestId !== this.radarRequestId) return;
          const articles = feed.days?.find((day) => day.date === today)?.articles ?? [];
          if (!articles.length) return;
          if (this.selectedDate() !== today) {
            if (
              !shouldRefreshRadarDate(
                this.autoFollowToday(),
                this.selectedDate(),
                today,
                articles.length,
              )
            )
              return;
            this.selectedDate.set(today);
          }
          this.signals.set(articles);
        },
      });
  }
  toggleAll(kind: 'technology' | 'interest'): void {
    const target = kind === 'technology' ? this.selectedTechnologyIds : this.selectedInterestIds;
    const options = kind === 'technology' ? this.technologyOptions() : this.interestOptions();
    target.set(target().length ? [] : options.map((option) => option.id));
    this.savedOnly.set(false);
    this.updateUrlState(typeof window === 'undefined' ? 0 : window.scrollY);
    this.reloadAfterFilterChange();
  }
  selectDate(index: number): void {
    this.scrollToRestore = typeof window === 'undefined' ? null : window.scrollY;
    this.autoFollowToday.set(false);
    this.selectedDate.set(this.dates()[index]);
    this.updateUrlState(this.scrollToRestore ?? 0);
    this.load();
  }
  moveDate(offset: number): void {
    const current = this.dates().indexOf(this.selectedDate());
    this.selectDate(Math.max(0, Math.min(this.dates().length - 1, current + offset)));
  }
  toggleFilter(kind: 'technology' | 'interest', id: string): void {
    const target = kind === 'technology' ? this.selectedTechnologyIds : this.selectedInterestIds;
    const options = kind === 'technology' ? this.technologyOptions() : this.interestOptions();
    target.set(toggleFilterSelection(target(), options, id));
    this.savedOnly.set(false);
    this.updateUrlState();
    this.reloadAfterFilterChange();
  }
  toggleSavedOnly(): void {
    this.autoFollowToday.set(false);
    this.savedOnly.update((value) => !value);
    this.updateUrlState();
    this.load();
  }
  showSavedFromNotice(): void {
    if (this.savedOnly()) return;
    this.toggleSavedOnly();
  }
  save(item: SignalItem): void {
    if (this.pending()) return;
    const current = this.signals().find((signal) => signal.articleId === item.articleId);
    const wasSaved = this.savedOnly() || !!current?.saved || !!item.saved;
    this.pending.set(item.articleId);
    const request = wasSaved ? this.api.unsave(item.articleId) : this.api.save(item.articleId);
    request.subscribe({
      next: () => {
        this.signals.update((all) =>
          wasSaved && this.savedOnly()
            ? all.filter((v) => v.articleId !== item.articleId)
            : all.map((v) => (v.articleId === item.articleId ? { ...v, saved: !v.saved } : v)),
        );
        this.saveConfirmations.update((ids) =>
          wasSaved
            ? ids.filter((id) => id !== item.articleId)
            : [...new Set([...ids, item.articleId])],
        );
        this.pending.set(null);
      },
      error: () => this.pending.set(null),
    });
  }
  feedback(item: SignalItem, value: 'useful' | 'not_useful'): void {
    if (this.pending()) return;
    this.pending.set(item.articleId);
    this.api.feedback(item.articleId, value).subscribe({
      next: () => {
        this.signals.update((all) =>
          all.map((v) => (v.articleId === item.articleId ? { ...v, feedback: value } : v)),
        );
        this.pending.set(null);
      },
      error: () => this.pending.set(null),
    });
  }
}
