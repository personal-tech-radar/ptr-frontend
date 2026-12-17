import { afterNextRender, ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { finalize, map, switchMap } from 'rxjs';
import { FrontendApiService } from '../../core/api/frontend-api.service';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { TaxonomyItem } from '../../core/models/api.models';
import { TaxonomySelectorComponent } from '../../shared/components/taxonomy-selector/taxonomy-selector.component';
import { HeaderComponent } from '../../shared/layout/header/header.component';
import { FooterComponent } from '../../shared/layout/footer/footer.component';

@Component({
  selector: 'app-profile-page',
  imports: [ReactiveFormsModule, TaxonomySelectorComponent, HeaderComponent, FooterComponent],
  templateUrl: './profile-page.component.html',
  styleUrl: './profile-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfilePageComponent {
  private readonly fb = inject(FormBuilder);
  private readonly api = inject(FrontendApiService);
  readonly auth = inject(AuthSessionService);
  private readonly router = inject(Router);
  readonly pending = signal(false);
  readonly profileSaveState = signal<'idle' | 'saved' | 'error'>('idle');
  readonly securityMessage = signal('');
  readonly dangerMessage = signal('');
  readonly deleteConfirmation = signal(false);
  readonly tab = signal<'profile' | 'tech' | 'interests' | 'security' | 'danger'>('profile');
  readonly technologyItems = signal<TaxonomyItem[]>([]);
  readonly interestItems = signal<TaxonomyItem[]>([]);
  readonly technologies = signal<TaxonomyItem[]>([]);
  readonly interests = signal<TaxonomyItem[]>([]);
  readonly profile = this.fb.nonNullable.group({
    displayName: ['', [Validators.required]],
    githubUrl: [''],
    timezone: [''],
    digestSubscribed: true,
  });
  readonly password = this.fb.nonNullable.group({
    currentPassword: ['', [Validators.required]],
    newPassword: ['', [Validators.required, Validators.minLength(8)]],
    repeatPassword: ['', [Validators.required]],
  });
  constructor() {
    afterNextRender(() => this.loadProfile());
  }
  private loadProfile(): void {
    this.api.me().subscribe({
      next: (u) => {
        this.auth.updateUser(u);
        this.profile.patchValue({
          displayName: u.displayName,
          githubUrl: u.githubUrl ?? '',
          timezone: u.timezone ?? '',
          digestSubscribed: u.digestSubscribed ?? true,
        });
      },
      error: () => undefined,
    });
    this.loadSelectedTaxonomy();
    this.api.taxonomy('technology').subscribe({
      next: (items) => this.technologyItems.set(items),
      error: () => undefined,
    });
    this.api.taxonomy('interest').subscribe({
      next: (items) => this.interestItems.set(items),
      error: () => undefined,
    });
  }
  private loadSelectedTaxonomy(): void {
    this.api.userTaxonomy().subscribe({
      next: (taxonomy) => this.applySelectedTaxonomy(taxonomy),
      error: () => undefined,
    });
  }
  private applySelectedTaxonomy(taxonomy: { technologyInterests: TaxonomyItem[] }): void {
    this.technologies.set(taxonomy.technologyInterests.filter((v) => v.kind === 'technology'));
    this.interests.set(taxonomy.technologyInterests.filter((v) => v.kind === 'interest'));
  }
  search(kind: 'technology' | 'interest', query: string): void {
    this.api.taxonomy(kind, query).subscribe({
      next: (items) =>
        kind === 'technology' ? this.technologyItems.set(items) : this.interestItems.set(items),
      error: () => undefined,
    });
  }
  save(): void {
    if (this.profile.invalid) return;
    this.profileSaveState.set('idle');
    this.pending.set(true);
    const v = this.profile.getRawValue();
    this.api
      .updateMe({
        displayName: v.displayName,
        githubUrl: v.githubUrl || null,
        timezone: v.timezone,
        digestSubscribed: v.digestSubscribed,
      })
      .pipe(
        switchMap(() =>
          this.api.onboarding({
            timezone: v.timezone,
            technologyInterests: [...this.technologies(), ...this.interests()].map((item) => ({
              kind: item.kind,
              name: item.name,
            })),
          }),
        ),
        switchMap((user) => this.api.userTaxonomy().pipe(map((taxonomy) => ({ user, taxonomy })))),
        finalize(() => this.pending.set(false)),
      )
      .subscribe({
        next: ({ user, taxonomy }) => {
          this.auth.updateUser(user);
          this.applySelectedTaxonomy(taxonomy);
          this.profileSaveState.set('saved');
        },
        error: () => this.profileSaveState.set('error'),
      });
  }
  profileSaveLabel(): string {
    if (this.profileSaveState() === 'saved') return 'Saved successfully';
    if (this.profileSaveState() === 'error') return 'Save failed — try again';
    return 'Save changes';
  }
  changePassword(): void {
    if (
      this.password.invalid ||
      this.password.controls.newPassword.value !== this.password.controls.repeatPassword.value
    ) {
      this.password.markAllAsTouched();
      return;
    }
    this.securityMessage.set('');
    this.pending.set(true);
    const v = this.password.getRawValue();
    this.api
      .changePassword(v.currentPassword, v.newPassword)
      .pipe(finalize(() => this.pending.set(false)))
      .subscribe({
        next: () => {
          this.password.reset();
          this.securityMessage.set('Password changed successfully.');
        },
        error: () => this.securityMessage.set('Password could not be changed.'),
      });
  }
  deleteAccount(): void {
    if (!this.deleteConfirmation()) {
      this.deleteConfirmation.set(true);
      return;
    }
    this.dangerMessage.set('');
    this.pending.set(true);
    this.api
      .deleteMe()
      .pipe(finalize(() => this.pending.set(false)))
      .subscribe({
        next: () => {
          this.auth.clear();
          void this.router.navigate(['/']);
        },
        error: () => this.dangerMessage.set('Account deletion failed. Please try again.'),
      });
  }
}
