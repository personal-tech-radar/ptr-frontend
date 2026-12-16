export function shouldRefreshRadarDate(
  autoFollowToday: boolean,
  selectedDate: string,
  today: string,
  articleCount: number,
): boolean {
  return autoFollowToday && selectedDate !== today && articleCount > 0;
}

export function shouldRefreshRadarToday(autoFollowToday: boolean, savedOnly: boolean): boolean {
  return autoFollowToday && !savedOnly;
}

export function shouldLoadRestoredRadarState(
  restoredUrlState: boolean,
  autoFollowToday: boolean,
  savedOnly: boolean,
): boolean {
  return restoredUrlState && (!autoFollowToday || savedOnly);
}

export function hasRadarFilters(
  technologyIds: readonly string[],
  interestIds: readonly string[],
  savedOnly = false,
): boolean {
  return savedOnly || technologyIds.length > 0 || interestIds.length > 0;
}
