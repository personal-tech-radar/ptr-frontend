import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { EMPTY, expand, finalize, forkJoin, map, reduce, Subscription } from 'rxjs';
import { FrontendApiService } from '../../core/api/frontend-api.service';
import {
  PipelineStatistics,
  PublicFilterOption,
  SignalItem,
  TaxonomyItem,
} from '../../core/models/api.models';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { toggleFilterSelection } from '../radar/radar-date-state';
import {
  DateNavigationComponent,
  buildRecentDates,
} from '../../shared/components/date-navigation/date-navigation.component';
import { RadarFeedComponent } from '../../shared/components/radar-feed/radar-feed.component';
import {
  RadarFiltersComponent,
  RadarFilterKind,
} from '../../shared/components/radar-filters/radar-filters.component';
import { FooterComponent } from '../../shared/layout/footer/footer.component';

@Component({
  selector: 'app-home-page',
  imports: [
    RouterLink,
    RadarFeedComponent,
    RadarFiltersComponent,
    DateNavigationComponent,
    FooterComponent,
  ],
  templateUrl: './home-page.component.html',
  styleUrl: './home-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomePageComponent {
  private readonly api = inject(FrontendApiService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private feedSubscription?: Subscription;
  readonly auth = inject(AuthSessionService);
  readonly signals = signal<SignalItem[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly email = signal('');
  readonly technologies = signal<PublicFilterOption[]>([]);
  readonly interests = signal<PublicFilterOption[]>([]);
  readonly selectedTechnologyIds = signal<string[]>([]);
  readonly selectedInterestIds = signal<string[]>([]);
  readonly dates = signal(buildRecentDates(new Date(), 30, 'UTC'));
  readonly selectedDate = signal(this.dates()[29]);
  readonly timelineLabels = computed(() =>
    this.dates().map((date) => {
      if (date === buildRecentDates(new Date(), 1, 'UTC')[0]) return 'Today';
      const value = new Date(`${date}T12:00:00Z`);
      return `${value.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })} ${String(value.getUTCDate()).padStart(2, '0')}`;
    }),
  );
  private automaticDate = true;
  readonly statistics = signal<PipelineStatistics | null>(null);

  constructor() {
    this.destroyRef.onDestroy(() => this.feedSubscription?.unsubscribe());
    forkJoin({
      technologies: this.loadCatalog('technology'),
      interests: this.loadCatalog('interest'),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ technologies, interests }) => {
          this.technologies.set(technologies.map(({ id, name }) => ({ id, name })));
          this.interests.set(interests.map(({ id, name }) => ({ id, name })));
          this.selectedTechnologyIds.set(this.technologies().map(({ id }) => id));
          this.selectedInterestIds.set(this.interests().map(({ id }) => id));
          this.loadFeed();
        },
        error: () => {
          this.error.set('The public catalog is temporarily unavailable. Please try again.');
          this.loading.set(false);
        },
      });
  }

  private loadCatalog(kind: 'technology' | 'interest') {
    let previousPage = 0;
    let totalPages = 0;
    const seenIds = new Set<string>();
    return this.api.publicTaxonomy(kind).pipe(
      expand((response) => {
        validateTaxonomyPage(response, kind, previousPage, totalPages);
        previousPage = response.meta.page;
        totalPages = response.meta.totalPages;
        return response.meta.page < response.meta.totalPages
          ? this.api.publicTaxonomy(kind, response.meta.page + 1)
          : EMPTY;
      }),
      map((response) => {
        if (!Array.isArray(response.data)) throw new Error(`Malformed ${kind} taxonomy response`);
        return response.data.map((item) => {
          if (
            !item ||
            typeof item.id !== 'string' ||
            typeof item.name !== 'string' ||
            seenIds.has(item.id)
          ) {
            throw new Error(`Malformed or duplicate ${kind} taxonomy item`);
          }
          seenIds.add(item.id);
          return item;
        });
      }),
      reduce((all, page) => [...all, ...page], [] as TaxonomyItem[]),
    );
  }

  selectDate(index: number): void {
    const selected = this.dates()[index];
    this.automaticDate = false;
    this.selectedDate.set(selected);
    this.loadFeed();
  }

  moveDate(offset: number): void {
    const current = this.dates().indexOf(this.selectedDate());
    this.selectDate(Math.max(0, Math.min(this.dates().length - 1, current + offset)));
  }

  toggleAll(kind: RadarFilterKind): void {
    const selected = kind === 'technology' ? this.selectedTechnologyIds : this.selectedInterestIds;
    const options = kind === 'technology' ? this.technologies() : this.interests();
    selected.set(selected().length ? [] : options.map(({ id }) => id));
    this.loadFeed();
  }

  toggleFilter({ kind, id }: { kind: RadarFilterKind; id: string }): void {
    const selected = kind === 'technology' ? this.selectedTechnologyIds : this.selectedInterestIds;
    const options = kind === 'technology' ? this.technologies() : this.interests();
    selected.set(toggleFilterSelection(selected(), options, id));
    this.loadFeed();
  }

  private loadFeed(): void {
    this.feedSubscription?.unsubscribe();
    this.error.set('');
    if (!this.selectedTechnologyIds().length && !this.selectedInterestIds().length) {
      this.signals.set([]);
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    this.feedSubscription = this.api
      .preview(
        this.automaticDate
          ? {
              technologyInterestIds: [
                ...this.selectedTechnologyIds(),
                ...this.selectedInterestIds(),
              ],
              latestAvailableDay: true,
            }
          : {
              technologyInterestIds: [
                ...this.selectedTechnologyIds(),
                ...this.selectedInterestIds(),
              ],
              dateFrom: this.selectedDate(),
              dateTo: this.selectedDate(),
            },
      )
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (response) => {
          if (this.automaticDate && response.selectedDate)
            this.applySelectedDate(response.selectedDate);
          this.signals.set(response.data);
          this.statistics.set(response.meta);
        },
        error: (error: unknown) => {
          const unavailable =
            error instanceof HttpErrorResponse && (error.status === 0 || error.status >= 500);
          this.error.set(
            unavailable
              ? 'The public radar is temporarily unavailable. Please try again.'
              : 'The public radar could not be loaded. Please try again.',
          );
          this.signals.set([]);
        },
      });
  }

  private applySelectedDate(date: string): void {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    if (!this.dates().includes(date)) {
      this.dates.set([...this.dates(), date].sort());
    }
    this.selectedDate.set(date);
  }

  subscribe(value: string): void {
    if (this.auth.authenticated()) void this.router.navigate(['/radar']);
    else void this.router.navigate(['/register'], { queryParams: { email: value } });
  }
}

const MAX_TAXONOMY_PAGES = 100;

function validateTaxonomyPage(
  response: unknown,
  kind: 'technology' | 'interest',
  previousPage: number,
  totalPages: number,
): asserts response is { data: TaxonomyItem[]; meta: { page: number; totalPages: number } } {
  const value = response as { data?: unknown; meta?: { page?: unknown; totalPages?: unknown } };
  const page = value.meta?.page;
  const pages = value.meta?.totalPages;
  const pageNumber = typeof page === 'number' ? page : Number.NaN;
  const totalPageNumber = typeof pages === 'number' ? pages : Number.NaN;
  const hasItems = Array.isArray(value.data) && value.data.length > 0;
  if (
    !Array.isArray(value.data) ||
    !Number.isInteger(page) ||
    !Number.isInteger(pages) ||
    pageNumber < 1 ||
    totalPageNumber < 0 ||
    totalPageNumber > MAX_TAXONOMY_PAGES ||
    (previousPage === 0 && pageNumber !== 1) ||
    (totalPageNumber === 0 && (pageNumber !== 1 || hasItems)) ||
    (hasItems && pageNumber > totalPageNumber) ||
    (previousPage > 0 && pageNumber !== previousPage + 1) ||
    (totalPages > 0 && totalPageNumber !== totalPages)
  ) {
    throw new Error(`Malformed ${kind} taxonomy pagination response`);
  }
}
