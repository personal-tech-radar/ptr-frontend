import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { PublicFilterOption } from '../../../core/models/api.models';

export type RadarFilterKind = 'technology' | 'interest';

@Component({
  selector: 'app-radar-filters',
  templateUrl: './radar-filters.component.html',
  styleUrl: './radar-filters.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RadarFiltersComponent {
  readonly kinds: RadarFilterKind[] = ['interest', 'technology'];
  readonly technologyOptions = input<PublicFilterOption[]>([]);
  readonly interestOptions = input<PublicFilterOption[]>([]);
  readonly selectedTechnologyIds = input<string[]>([]);
  readonly selectedInterestIds = input<string[]>([]);
  readonly showSaved = input(false);
  readonly savedOnly = input(false);
  readonly toggled = output<{ kind: RadarFilterKind; id: string }>();
  readonly toggledAll = output<RadarFilterKind>();
  readonly savedToggled = output<void>();

  options(kind: RadarFilterKind): PublicFilterOption[] {
    return kind === 'technology' ? this.technologyOptions() : this.interestOptions();
  }

  selected(kind: RadarFilterKind): string[] {
    return kind === 'technology' ? this.selectedTechnologyIds() : this.selectedInterestIds();
  }

  toggle(kind: RadarFilterKind, id: string): void {
    this.toggled.emit({ kind, id });
  }

  toggleAll(kind: RadarFilterKind): void {
    this.toggledAll.emit(kind);
  }
}
