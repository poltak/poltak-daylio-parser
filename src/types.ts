export type UnknownMoodBehavior = "null" | "error";

export interface ParseOptions {
  /**
   * Optional dictionary to remap activity labels from the CSV into canonical names.
   * Keys are matched using `normalizeActivityKey`.
   */
  activityMap?: Record<string, string>;
  /**
   * Optional dictionary mapping mood labels (for example "bad", "good") to numeric scores.
   * Keys are matched using `normalizeMoodKey`.
   */
  moodScoreMap?: Record<string, number>;
  /**
   * Function used to normalize activity labels before map lookup.
   * Default behavior trims, collapses repeated whitespace, and lowercases.
   */
  normalizeActivityKey?: (activity: string) => string;
  /**
   * Function used to normalize mood labels before mood-score lookup.
   * Default behavior trims, collapses repeated whitespace, and lowercases.
   */
  normalizeMoodKey?: (mood: string) => string;
  /**
   * If true, activities that are not found in `activityMap` are kept as-is.
   * If false, unmapped activities are omitted from `activities`.
   */
  preserveUnmappedActivities?: boolean;
  /**
   * Behavior when `moodScoreMap` is provided but an entry's mood is not found.
   * "null" keeps parsing and sets `moodScore` to null; "error" throws.
   */
  onUnknownMood?: UnknownMoodBehavior;
  /**
   * If true, duplicate activities within a single entry are removed.
   */
  dedupeActivitiesPerEntry?: boolean;
  /**
   * If true, collapses repeated whitespace in parsed fields (except note body line breaks).
   * If false, values are only trimmed.
   */
  trimExtraWhitespace?: boolean;
}

export interface DaylioEntry {
  id: string;
  fullDate: string;
  weekday: string;
  time: string;
  moodLabel: string;
  moodScore: number | null;
  activitiesRaw: string[];
  activities: string[];
  noteTitle: string | null;
  note: string | null;
}

export interface DaylioDateRange {
  start: string | null;
  end: string | null;
}

export interface DaylioMeta {
  moodsSeen: string[];
  activitiesSeen: string[];
  entryCount: number;
  dateRange: DaylioDateRange;
}

export interface DaylioDataset {
  entries: DaylioEntry[];
  meta: DaylioMeta;
}

export interface ActivityStat {
  activity: string;
  entryCount: number;
  entryShare: number;
  moodScoreAverage: number | null;
  moodScoreCount: number;
}
