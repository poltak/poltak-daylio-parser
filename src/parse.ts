import { defaultCleanValue, defaultNormalizeKey } from "./normalize.js";
import type { DaylioDataset, DaylioEntry, ParseOptions } from "./types.js";

const REQUIRED_COLUMNS = ["full_date", "weekday", "time", "mood", "activities"] as const;
const OPTIONAL_COLUMNS = ["note_title", "note"] as const;

type RequiredColumn = (typeof REQUIRED_COLUMNS)[number];
type OptionalColumn = (typeof OPTIONAL_COLUMNS)[number];
type ColumnIndexes = Record<RequiredColumn | OptionalColumn, number>;

export function parseDaylioCsv(input: string | Uint8Array, options: ParseOptions = {}): DaylioDataset {
  const csvText = removeBom(decodeInput(input));
  const rows = parseCsvRows(csvText);

  if (rows.length === 0) {
    return {
      entries: [],
      meta: {
        moodsSeen: [],
        activitiesSeen: [],
        entryCount: 0,
        dateRange: { start: null, end: null }
      }
    };
  }

  const header = rows[0];
  const indexes = buildColumnIndexes(header);

  const normalizeActivityKey = options.normalizeActivityKey ?? defaultNormalizeKey;
  const normalizeMoodKey = options.normalizeMoodKey ?? defaultNormalizeKey;
  const trimExtraWhitespace = options.trimExtraWhitespace ?? true;
  const preserveUnmappedActivities = options.preserveUnmappedActivities ?? true;
  const onUnknownMood = options.onUnknownMood ?? "null";
  const dedupeActivitiesPerEntry = options.dedupeActivitiesPerEntry ?? false;

  const normalizedActivityMap = normalizeMap(
    options.activityMap,
    normalizeActivityKey,
    trimExtraWhitespace
  );
  const normalizedMoodMap = normalizeMap(options.moodScoreMap, normalizeMoodKey, trimExtraWhitespace);

  const entries: DaylioEntry[] = [];

  for (let rowIndex = 1; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex];
    if (row.length === 1 && row[0].trim() === "") {
      continue;
    }

    const fullDate = getField(row, indexes.full_date, trimExtraWhitespace);
    const weekday = getField(row, indexes.weekday, trimExtraWhitespace);
    const time = getField(row, indexes.time, trimExtraWhitespace);
    const moodLabel = getField(row, indexes.mood, trimExtraWhitespace);
    const activitiesField = getField(row, indexes.activities, false);
    const noteTitle = nullableField(getField(row, indexes.note_title, trimExtraWhitespace));
    const note = nullableField(getNoteField(row, indexes.note));

    const activitiesRaw = splitActivities(activitiesField, trimExtraWhitespace);
    const activities = mapActivities({
      activitiesRaw,
      normalizedActivityMap,
      normalizeActivityKey,
      preserveUnmappedActivities,
      dedupeActivitiesPerEntry,
      trimExtraWhitespace
    });

    const moodScore = mapMoodScore({
      moodLabel,
      normalizedMoodMap,
      normalizeMoodKey,
      onUnknownMood,
      trimExtraWhitespace
    });

    entries.push({
      id: `${fullDate}T${time}#${rowIndex}`,
      fullDate,
      weekday,
      time,
      moodLabel,
      moodScore,
      activitiesRaw,
      activities,
      noteTitle,
      note
    });
  }

  return {
    entries,
    meta: buildMeta(entries)
  };
}

function decodeInput(input: string | Uint8Array): string {
  if (typeof input === "string") {
    return input;
  }

  return new TextDecoder("utf-8").decode(input);
}

function removeBom(content: string): string {
  if (content.charCodeAt(0) === 0xfeff) {
    return content.slice(1);
  }
  return content;
}

function parseCsvRows(content: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < content.length; i += 1) {
    const ch = content[i];
    const next = content[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      continue;
    }

    if (ch === ",") {
      row.push(field);
      field = "";
      continue;
    }

    if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      continue;
    }

    if (ch === "\r") {
      continue;
    }

    field += ch;
  }

  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

function buildColumnIndexes(header: string[]): ColumnIndexes {
  const indexes = {} as ColumnIndexes;

  for (const column of REQUIRED_COLUMNS) {
    const index = header.indexOf(column);
    if (index === -1) {
      throw new Error(`Missing required Daylio column: ${column}`);
    }
    indexes[column] = index;
  }

  for (const column of OPTIONAL_COLUMNS) {
    indexes[column] = header.indexOf(column);
  }

  return indexes;
}

function getField(row: string[], index: number, trimExtraWhitespace: boolean): string {
  if (index < 0) {
    return "";
  }

  const value = row[index] ?? "";
  return defaultCleanValue(value, trimExtraWhitespace);
}

function getNoteField(row: string[], index: number): string {
  if (index < 0) {
    return "";
  }

  const value = row[index] ?? "";
  return value.trim();
}

function nullableField(value: string): string | null {
  return value === "" ? null : value;
}

function splitActivities(value: string, trimExtraWhitespace: boolean): string[] {
  if (value === "") {
    return [];
  }

  return value
    .split("|")
    .map((activity) => defaultCleanValue(activity, trimExtraWhitespace))
    .filter((activity) => activity !== "");
}

function normalizeMap<T>(
  map: Record<string, T> | undefined,
  normalizeKey: (value: string) => string,
  trimExtraWhitespace: boolean
): Record<string, T> {
  if (!map) {
    return {};
  }

  const normalized: Record<string, T> = {};

  for (const [key, value] of Object.entries(map)) {
    const normalizedKey = normalizeKey(defaultCleanValue(key, trimExtraWhitespace));
    normalized[normalizedKey] = value;
  }

  return normalized;
}

function mapActivities(input: {
  activitiesRaw: string[];
  normalizedActivityMap: Record<string, string>;
  normalizeActivityKey: (activity: string) => string;
  preserveUnmappedActivities: boolean;
  dedupeActivitiesPerEntry: boolean;
  trimExtraWhitespace: boolean;
}): string[] {
  const mapped: string[] = [];

  for (const activity of input.activitiesRaw) {
    const key = input.normalizeActivityKey(defaultCleanValue(activity, input.trimExtraWhitespace));
    const mappedValue = input.normalizedActivityMap[key];

    if (mappedValue !== undefined) {
      mapped.push(defaultCleanValue(mappedValue, input.trimExtraWhitespace));
      continue;
    }

    if (input.preserveUnmappedActivities) {
      mapped.push(activity);
    }
  }

  if (!input.dedupeActivitiesPerEntry) {
    return mapped;
  }

  return Array.from(new Set(mapped));
}

function mapMoodScore(input: {
  moodLabel: string;
  normalizedMoodMap: Record<string, number>;
  normalizeMoodKey: (mood: string) => string;
  onUnknownMood: "null" | "error";
  trimExtraWhitespace: boolean;
}): number | null {
  if (Object.keys(input.normalizedMoodMap).length === 0) {
    return null;
  }

  const key = input.normalizeMoodKey(defaultCleanValue(input.moodLabel, input.trimExtraWhitespace));
  const score = input.normalizedMoodMap[key];

  if (score !== undefined) {
    return score;
  }

  if (input.onUnknownMood === "error") {
    throw new Error(`Unknown mood label: ${input.moodLabel}`);
  }

  return null;
}

function buildMeta(entries: DaylioEntry[]): DaylioDataset["meta"] {
  const moodsSeen = Array.from(new Set(entries.map((entry) => entry.moodLabel))).sort((a, b) =>
    a.localeCompare(b)
  );
  const activitiesSeen = Array.from(
    new Set(entries.flatMap((entry) => entry.activities))
  ).sort((a, b) => a.localeCompare(b));

  const dates = entries.map((entry) => entry.fullDate).filter((value) => value !== "").sort();
  const dateRange = {
    start: dates[0] ?? null,
    end: dates[dates.length - 1] ?? null
  };

  return {
    moodsSeen,
    activitiesSeen,
    entryCount: entries.length,
    dateRange
  };
}
