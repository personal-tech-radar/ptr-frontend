import { afterNextRender, ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { debounceTime, finalize, map, Subject, switchMap } from 'rxjs';
import { FrontendApiService } from '../../core/api/frontend-api.service';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { AnalyticsService } from '../../core/analytics/analytics.service';
import { TaxonomyItem, TaxonomyKind } from '../../core/models/api.models';
import { TaxonomySelectorComponent } from '../../shared/components/taxonomy-selector/taxonomy-selector.component';
import { HeaderComponent } from '../../shared/layout/header/header.component';
import { FooterComponent } from '../../shared/layout/footer/footer.component';
import { isEmailAction } from '../../core/notice/email-action-notice.service';

@Component({
  selector: 'app-onboarding-page',
  imports: [ReactiveFormsModule, TaxonomySelectorComponent, HeaderComponent, FooterComponent],
  templateUrl: './onboarding-page.component.html',
  styleUrl: './onboarding-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OnboardingPageComponent {
  private readonly fb = inject(FormBuilder);
  private readonly api = inject(FrontendApiService);
  private readonly auth = inject(AuthSessionService);
  private readonly analytics = inject(AnalyticsService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly queries = new Subject<{ kind: TaxonomyKind; q: string }>();
  readonly technologyItems = signal<TaxonomyItem[]>([]);
  readonly interestItems = signal<TaxonomyItem[]>([]);
  readonly technologies = signal<TaxonomyItem[]>([]);
  readonly interests = signal<TaxonomyItem[]>([]);
  readonly pending = signal(false);
  readonly error = signal('');
  readonly step = signal(0);
  readonly steps = ['Interests · Discover', 'Tech stack · Protect', 'Review'];
  readonly form = this.fb.nonNullable.group({
    timezone: ['', [Validators.required]],
  });

  constructor() {
    afterNextRender(() => {
      this.auth.restore().subscribe({
        next: (user) => {
          if (user && !user.onboardingCompletedAt) this.analytics.trackOnboardingStart(user.id);
        },
        error: () => undefined,
      });
      this.form.controls.timezone.setValue(
        Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      );
      this.loadOptions();
    });
    this.queries
      .pipe(
        debounceTime(200),
        switchMap((request) =>
          this.api
            .taxonomy(request.kind, request.q)
            .pipe(map((items) => ({ kind: request.kind, items }))),
        ),
      )
      .subscribe({
        next: ({ kind, items }) =>
          kind === 'interest' ? this.interestItems.set(items) : this.technologyItems.set(items),
        error: () => this.error.set('No matches in the index.'),
      });
  }
  private loadOptions(): void {
    this.api.taxonomy('technology').subscribe({ next: (items) => this.technologyItems.set(items) });
    this.api.taxonomy('interest').subscribe({ next: (items) => this.interestItems.set(items) });
  }
  search(kind: TaxonomyKind, query: string): void {
    this.queries.next({ kind, q: query });
  }
  next(): void {
    if (this.step() < this.steps.length - 1) this.step.update((value) => value + 1);
    else this.submit();
  }
  back(): void {
    this.step.update((value) => Math.max(0, value - 1));
  }
  stepMark(index: number): string {
    return index < this.step() ? '[x]' : index === this.step() ? '[>]' : '[ ]';
  }
  submit(): void {
    if (this.pending()) return;
    if (this.form.invalid || !this.technologies().length || !this.interests().length) {
      this.error.set('Choose at least one interest and technology.');
      return;
    }
    this.pending.set(true);
    const value = this.form.getRawValue();
    this.api
      .onboarding({
        ...value,
        technologyInterests: [...this.interests(), ...this.technologies()].map(
          ({ kind, name }) => ({ kind, name }),
        ),
      })
      .pipe(finalize(() => this.pending.set(false)))
      .subscribe({
        next: (user) => {
          this.auth.updateUser(user);
          if (user.onboardingCompletedAt) this.analytics.trackOnboardingComplete(user.id);
          const emailAction = this.route.snapshot.queryParamMap.get('emailAction');
          void this.router.navigate(['/radar'], {
            queryParams: isEmailAction(emailAction) ? { emailAction } : undefined,
          });
        },
        error: () => this.error.set('We could not save your radar setup.'),
      });
  }
}
