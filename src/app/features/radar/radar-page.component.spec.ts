import { describe, expect, it } from 'vitest';
import {
  hasRadarFilters,
  shouldLoadRestoredRadarState,
  shouldRefreshRadarToday,
  shouldRefreshRadarDate,
  toggleFilterSelection,
} from './radar-date-state';

describe('shared radar filter selection', () => {
  const options = [{ id: 'one' }, { id: 'two' }];

  it('keeps group-header behavior separate from individual toggles', () => {
    expect(toggleFilterSelection(['one', 'two'], options, 'two')).toEqual(['two']);
    expect(toggleFilterSelection(['two'], options, 'two')).toEqual([]);
  });

  it('allows a one-option group to become empty', () => {
    expect(toggleFilterSelection(['only'], [{ id: 'only' }], 'only')).toEqual([]);
  });
});

describe('authenticated radar filter requests', () => {
  it('requires at least one interest or technology for a normal feed', () => {
    expect(hasRadarFilters([], [])).toBe(false);
    expect(hasRadarFilters(['technology-1'], [])).toBe(true);
    expect(hasRadarFilters([], ['interest-1'])).toBe(true);
  });

  it('keeps saved-only requests valid without taxonomy filters', () => {
    expect(hasRadarFilters([], [], true)).toBe(true);
  });
});

describe('shouldRefreshRadarDate', () => {
  it('keeps a manually selected date when new articles arrive today', () => {
    expect(shouldRefreshRadarDate(false, '2026-08-13', '2026-08-14', 1)).toBe(false);
  });

  it('allows the first valid today response to move the automatic view', () => {
    expect(shouldRefreshRadarDate(true, '2026-08-13', '2026-08-14', 1)).toBe(true);
    expect(shouldRefreshRadarDate(true, '2026-08-13', '2026-08-14', 0)).toBe(false);
  });
});

describe('saved-only today refresh guard', () => {
  it('does not invoke the ordinary today feed refresh for saved=1 with follow=1', () => {
    expect(shouldRefreshRadarToday(true, true)).toBe(false);
    expect(shouldRefreshRadarToday(false, true)).toBe(false);
    expect(shouldRefreshRadarToday(true, false)).toBe(true);
  });
});

describe('saved-only radar behavior', () => {
  it('does not fall back to the ordinary week request when restoring saved-only state', () => {
    expect(shouldLoadRestoredRadarState(true, true, true)).toBe(true);
  });

  it('keeps the ordinary week request for a fresh radar load', () => {
    expect(shouldLoadRestoredRadarState(false, true, false)).toBe(false);
  });
});
