import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { SignalItem } from '../../../core/models/api.models';
import { FeedSkeletonComponent } from '../feed-skeleton/feed-skeleton.component';
import { SignalCardComponent } from '../signal-card/signal-card.component';

@Component({
  selector: 'app-radar-feed',
  imports: [FeedSkeletonComponent, SignalCardComponent],
  templateUrl: './radar-feed.component.html',
  styleUrl: './radar-feed.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RadarFeedComponent {
  readonly directions = ['discover', 'protect'] as const;
  readonly signals = input<SignalItem[]>([]);
  readonly loading = input(false);
  readonly error = input('');
  readonly hideEmptyProtect = input(false);
  readonly flat = input(false);
  readonly actions = input(false);
  readonly savedOnly = input(false);
  readonly pending = input<string | null>(null);
  readonly saveConfirmations = input<string[]>([]);
  readonly save = output<SignalItem>();
  readonly feedback = output<{ item: SignalItem; value: 'useful' | 'not_useful' }>();

  articles(direction: 'discover' | 'protect'): SignalItem[] {
    return this.signals().filter((item) => item.direction === direction);
  }
}
