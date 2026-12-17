import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  PLATFORM_ID,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

@Component({
  selector: 'app-date-navigation',
  templateUrl: './date-navigation.component.html',
  styleUrl: './date-navigation.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DateNavigationComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly labels = input(buildRecentDateLabels());
  readonly active = input(0);
  readonly disabled = input(false);
  readonly selected = output<number>();
  readonly previous = output<void>();
  readonly next = output<void>();
  readonly desktopStart = computed(
    () => buildDesktopDateWindow(this.labels().length, this.active()).start,
  );

  constructor() {
    afterRenderEffect(() => {
      this.labels();
      this.active();
      if (!this.browser) return;
      const days = this.host.nativeElement.querySelector<HTMLElement>('.days');
      const active = days?.querySelector<HTMLElement>(`[data-date-index="${this.active()}"]`);
      if (!days || !active) return;
      days.scrollLeft = Math.max(
        0,
        active.offsetLeft - (days.clientWidth - active.offsetWidth) / 2,
      );
    });
  }

  isDesktopVisible(index: number): boolean {
    return index >= this.desktopStart() && index < this.desktopStart() + 7;
  }
}

export function buildDesktopDateWindow(
  length: number,
  active: number,
): { start: number; end: number } {
  const visible = Math.min(7, Math.max(0, length));
  const start = Math.min(Math.max(0, active - visible + 1), Math.max(0, length - visible));
  return { start, end: start + visible };
}

function calendarDate(now: Date, timeZone: string): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const value = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return new Date(
    Date.UTC(Number(value['year']), Number(value['month']) - 1, Number(value['day'])),
  );
}

export function buildRecentDates(now = new Date(), length = 7, timeZone = 'UTC'): string[] {
  const today = calendarDate(now, timeZone);
  return Array.from({ length }, (_, index) => {
    const date = new Date(today);
    date.setUTCDate(today.getUTCDate() - (length - 1 - index));
    return date.toISOString().slice(0, 10);
  });
}

export function buildRecentDateLabels(now = new Date(), length = 7, timeZone = 'UTC'): string[] {
  const dates = buildRecentDates(now, length, timeZone);
  const today = dates[dates.length - 1];
  return Array.from({ length }, (_, index) => {
    const date = new Date(`${dates[index]}T12:00:00Z`);
    if (dates[index] === today) return 'Today';
    return `${date.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })} ${String(date.getUTCDate()).padStart(2, '0')}`;
  });
}
