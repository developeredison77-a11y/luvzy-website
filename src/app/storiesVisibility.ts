// Last story switch the server reported, kept across Home visits so a section the admin
// turned off does not flash its skeleton while the story settings load again.
let lastKnownStoriesEnabled = true;

export function storiesLastKnownEnabled() { return lastKnownStoriesEnabled; }

export function rememberStoriesEnabled(enabled: boolean) { lastKnownStoriesEnabled = enabled; }

/** Test hook: forget the remembered story switch between tests. */
export function resetStoriesVisibilityMemory() { lastKnownStoriesEnabled = true; }
