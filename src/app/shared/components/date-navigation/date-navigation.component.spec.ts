import { describe, expect, it } from 'vitest';
import {
  buildDesktopDateWindow,
  buildRecentDateLabels,
  buildRecentDates,
} from './date-navigation.component';

describe('desktop date navigation window', () => {
  it('keeps an active historical anchor inside the visible seven-day window', () => {
    expect(buildDesktopDateWindow(30, 0)).toEqual({ start: 0, end: 7 });
    expect(buildDesktopDateWindow(30, 29)).toEqual({ start: 23, end: 30 });
    expect(buildDesktopDateWindow(30, 12)).toEqual({ start: 6, end: 13 });
  });
});

describe('buildRecentDateLabels', () => {
  it('builds the seven-day design window ending in Today', () => {
    expect(buildRecentDateLabels(new Date('2026-08-14T12:00:00Z'))).toEqual([
      'Sat 08',
      'Sun 09',
      'Mon 10',
      'Tue 11',
      'Wed 12',
      'Thu 13',
      'Today',
    ]);
  });

  it('builds API-safe dates for the same seven-day window', () => {
    expect(buildRecentDates(new Date('2026-08-14T12:00:00Z'))).toEqual([
      '2026-08-08',
      '2026-08-09',
      '2026-08-10',
      '2026-08-11',
      '2026-08-12',
      '2026-08-13',
      '2026-08-14',
    ]);
  });

  it('uses the supplied user timezone for the calendar day', () => {
    const lateUtc = new Date('2026-08-14T23:30:00Z');

    expect(buildRecentDates(lateUtc, 2, 'America/Los_Angeles')).toEqual([
      '2026-08-13',
      '2026-08-14',
    ]);
    expect(buildRecentDateLabels(lateUtc, 2, 'America/Los_Angeles')).toEqual(['Thu 13', 'Today']);
  });
});
