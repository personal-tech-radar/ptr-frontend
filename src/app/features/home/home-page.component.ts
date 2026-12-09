import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { EMPTY, expand, finalize, forkJoin, map, reduce } from 'rxjs';
import { FrontendApiService } from '../../core/api/frontend-api.service';
import { PipelineStatistics, PublicFilterOption, SignalItem } from '../../core/models/api.models';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import {
  DateNavigationComponent,
  buildRecentDateLabels,
  buildRecentDates,
} from '../../shared/components/date-navigation/date-navigation.component';
import { FeedSkeletonComponent } from '../../shared/components/feed-skeleton/feed-skeleton.component';
import { IdeFilterPopupComponent } from '../../shared/components/ide-filter-popup/ide-filter-popup.component';
import { SignalCardComponent } from '../../shared/components/signal-card/signal-card.component';
import { FooterComponent } from '../../shared/layout/footer/footer.component';
import { hasRadarFilters } from '../radar/radar-date-state';

type FilterName = 'technology' | 'interest';

@Component({
  selector: 'app-home-page',
  imports: [
    RouterLink,
    SignalCardComponent,
    DateNavigationComponent,
    FeedSkeletonComponent,
    IdeFilterPopupComponent,
    FooterComponent,
  ],
  templateUrl: './home-page.component.html',
  styleUrl: './home-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomePageComponent {
  private readonly api = inject(FrontendApiService);
  private readonly router = inject(Router);
  private previewRequestId = 0;
  readonly auth = inject(AuthSessionService);
  readonly signals = signal<SignalItem[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly email = signal('');
  readonly openFilter = signal<FilterName | null>(null);
  readonly technologies = signal<PublicFilterOption[]>([]);
  readonly interests = signal<PublicFilterOption[]>([]);
  readonly selectedTechnologyIds = signal<string[]>([]);
  readonly selectedInterestIds = signal<string[]>([]);
  readonly dates = signal(buildRecentDates(new Date(), 30));
  readonly selectedDate = signal(this.dates()[29]);
  readonly timelineLabels = computed(() =>
    buildRecentDateLabels(new Date(`${this.dates()[29]}T12:00:00Z`), 30),
  );
  readonly statistics = signal<PipelineStatistics | null>(null);
  constructor() {
    forkJoin({
      technologies: this.loadCatalog('technology'),
      interests: this.loadCatalog('interest'),
    }).subscribe({
      next: ({ technologies, interests }) => {
        this.technologies.set(technologies.map(({ id, name }) => ({ id, name })));
        this.interests.set(interests.map(({ id, name }) => ({ id, name })));
        this.selectedTechnologyIds.set(
          this.technologies()
            .slice(0, 4)
            .map((item) => item.id),
        );
        this.selectedInterestIds.set(
          this.interests()
            .slice(0, 3)
            .map((item) => item.id),
        );
        this.loadPreview();
      },
      error: () => {
        this.error.set('No signals match your current filters.');
        this.loading.set(false);
      },
    });
  }

  private loadCatalog(kind: 'technology' | 'interest') {
    return this.api.publicTaxonomy(kind).pipe(
      expand((response) =>
        response.meta.page < response.meta.totalPages
          ? this.api.publicTaxonomy(kind, response.meta.page + 1)
          : EMPTY,
      ),
      map((response) => response.data),
      reduce(
        (all, page) => [...all, ...page],
        [] as import('../../core/models/api.models').TaxonomyItem[],
      ),
    );
  }

  selectDate(id: string): void {
    this.selectedDate.set(id);
    this.openFilter.set(null);
    this.loadPreview();
  }

  moveDate(offset: number): void {
    const current = this.dates().indexOf(this.selectedDate());
    const next = Math.max(0, Math.min(this.dates().length - 1, current + offset));
    this.selectDate(this.dates()[next]);
  }

  toggleOpen(filter: FilterName): void {
    this.openFilter.update((current) => (current === filter ? null : filter));
  }

  toggleSelection(kind: FilterName, id: string): void {
    const target = kind === 'technology' ? this.selectedTechnologyIds : this.selectedInterestIds;
    target.update((ids) => (ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id]));
    this.loadPreview();
  }

  selectedOptions(kind: FilterName): PublicFilterOption[] {
    const options = kind === 'technology' ? this.technologies() : this.interests();
    const ids = kind === 'technology' ? this.selectedTechnologyIds() : this.selectedInterestIds();
    return options.filter((option) => ids.includes(option.id));
  }

  loadPreview(): void {
    const requestId = ++this.previewRequestId;
    if (!hasRadarFilters(this.selectedTechnologyIds(), this.selectedInterestIds())) {
      this.signals.set([]);
      this.loading.set(false);
      this.error.set('');
      return;
    }
    this.loading.set(true);
    this.error.set('');
    this.api
      .preview({
        technologyInterestIds: [...this.selectedTechnologyIds(), ...this.selectedInterestIds()],
        dateFrom: this.selectedDate(),
        dateTo: this.selectedDate(),
      })
      .pipe(
        finalize(() => {
          if (requestId === this.previewRequestId) this.loading.set(false);
        }),
      )
      .subscribe({
        next: (preview) => {
          if (requestId !== this.previewRequestId) return;
          this.signals.set(preview.data);
          this.statistics.set(preview.meta);
        },
        error: () => {
          if (requestId === this.previewRequestId)
            this.error.set('No signals match your current filters.');
        },
      });
  }

  subscribe(value: string): void {
    if (this.auth.authenticated()) void this.router.navigate(['/radar']);
    else void this.router.navigate(['/register'], { queryParams: { email: value } });
  }
}
