import { describe, expect, it } from 'vitest';
import { hasRadarFilters } from '../radar/radar-date-state';

describe('guest preview filter requests', () => {
  it('does not request a preview when both filter groups are empty', () => {
    expect(hasRadarFilters([], [])).toBe(false);
  });

  it('requests a preview when either filter group has a selection', () => {
    expect(hasRadarFilters(['technology-1'], [])).toBe(true);
    expect(hasRadarFilters([], ['interest-1'])).toBe(true);
  });
});
