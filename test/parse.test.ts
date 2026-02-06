import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { parseDaylioFile } from "poltak-daylio-parser/node";
import { getActivityStats, groupByDate, parseDaylioCsv } from "poltak-daylio-parser";

let sampleCsv = "";

beforeAll(() => {
  sampleCsv = readFileSync(new URL("./fixtures/daylio_export.sample.csv", import.meta.url), "utf8");
});

describe("parseDaylioCsv", () => {
  it("parses sample Daylio export with optional columns", () => {
    const dataset = parseDaylioCsv(sampleCsv);

    expect(dataset.meta.entryCount).toBe(4);
    expect(dataset.entries.length).toBe(dataset.meta.entryCount);
    expect(dataset.entries[0]?.fullDate).toBe("2026-02-05");
    expect(dataset.entries[0]?.moodLabel).toBe("good");
    expect(dataset.entries[0]?.moodScore).toBeNull();
    expect(Array.isArray(dataset.entries[0]?.activities)).toBe(true);
    expect(dataset.meta.dateRange.start).toBe("2026-02-03");
    expect(dataset.meta.dateRange.end).toBe("2026-02-05");
  });

  it("accepts Uint8Array input for browser-friendly parsing", () => {
    const bytes = new TextEncoder().encode(sampleCsv);
    const dataset = parseDaylioCsv(bytes);

    expect(dataset.meta.entryCount).toBe(4);
    expect(dataset.entries.length).toBe(dataset.meta.entryCount);
    expect(dataset.entries[0]?.fullDate).toBe("2026-02-05");
    expect(dataset.entries[0]?.moodLabel).toBe("good");
    expect(dataset.entries[0]?.moodScore).toBeNull();
    expect(Array.isArray(dataset.entries[0]?.activities)).toBe(true);
    expect(dataset.meta.dateRange.start).toBe("2026-02-03");
    expect(dataset.meta.dateRange.end).toBe("2026-02-05");
  });

  it("treats missing note columns as null", () => {
    const csv = [
      "full_date,date,weekday,time,mood,activities",
      '2025-01-01,January 1,Wednesday,09:00,good,"walk | code"'
    ].join("\n");

    const dataset = parseDaylioCsv(csv);
    expect(dataset.entries[0]?.noteTitle).toBeNull();
    expect(dataset.entries[0]?.note).toBeNull();
  });

  it("parses note fields when present in Daylio rows", () => {
    const dataset = parseDaylioCsv(sampleCsv);
    const withNote = dataset.entries.find((entry) => entry.noteTitle !== null || entry.note !== null);

    expect(withNote).toBeDefined();
    expect(withNote?.noteTitle).toBe("Reflect");
    expect(withNote?.note).toBe("Felt productive");
  });

  it("activityMap remaps activity labels and keeps raw activities", () => {
    const csv = [
      "full_date,date,weekday,time,mood,activities,note_title,note",
      '2025-01-01,January 1,Wednesday,09:00,good,"x1 | encoded_activity | walk",,""'
    ].join("\n");

    const dataset = parseDaylioCsv(csv, {
      activityMap: {
        x1: "deep work",
        encoded_activity: "socializing"
      }
    });

    const entry = dataset.entries[0];
    expect(entry?.activitiesRaw).toEqual(["x1", "encoded_activity", "walk"]);
    expect(entry?.activities).toEqual(["deep work", "socializing", "walk"]);
  });

  it("moodScoreMap maps mood labels to numeric scores", () => {
    const csv = [
      "full_date,date,weekday,time,mood,activities,note_title,note",
      '2025-01-01,January 1,Wednesday,09:00,awful,"walk",,""',
      '2025-01-02,January 2,Thursday,09:00,fantastic,"walk",,""'
    ].join("\n");

    const dataset = parseDaylioCsv(csv, {
      moodScoreMap: {
        awful: 1,
        fantastic: 5
      }
    });

    expect(dataset.entries[0]?.moodScore).toBe(1);
    expect(dataset.entries[1]?.moodScore).toBe(5);
  });

  it("onUnknownMood=error throws for moods missing from moodScoreMap", () => {
    const csv = [
      "full_date,date,weekday,time,mood,activities,note_title,note",
      '2025-01-01,January 1,Wednesday,09:00,good,"walk",,""'
    ].join("\n");

    expect(() =>
      parseDaylioCsv(csv, {
        moodScoreMap: { bad: 2 },
        onUnknownMood: "error"
      })
    ).toThrowError(/Unknown mood label: good/);
  });

  it("supports commas and newlines inside quoted notes", () => {
    const csv = [
      "full_date,date,weekday,time,mood,activities,note_title,note",
      '2025-01-01,January 1,Wednesday,09:00,good,"walk","Title, with comma","Line 1',
      'Line 2"'
    ].join("\n");

    const dataset = parseDaylioCsv(csv);
    const entry = dataset.entries[0];

    expect(entry?.noteTitle).toBe("Title, with comma");
    expect(entry?.note).toBe("Line 1\nLine 2");
  });
});

describe("node subpath", () => {
  it("parseDaylioFile works from Node-only entry", async () => {
    const dataset = await parseDaylioFile(
      fileURLToPath(new URL("./fixtures/daylio_export.sample.csv", import.meta.url))
    );

    expect(dataset.meta.entryCount).toBe(4);
    expect(dataset.entries.length).toBe(dataset.meta.entryCount);
    expect(dataset.entries[0]?.fullDate).toBe("2026-02-05");
    expect(dataset.entries[0]?.moodLabel).toBe("good");
    expect(dataset.entries[0]?.moodScore).toBeNull();
    expect(Array.isArray(dataset.entries[0]?.activities)).toBe(true);
    expect(dataset.meta.dateRange.start).toBe("2026-02-03");
    expect(dataset.meta.dateRange.end).toBe("2026-02-05");
  });
});

describe("stats helpers", () => {
  it("groupByDate groups entries by fullDate", () => {
    const dataset = parseDaylioCsv(sampleCsv);
    const grouped = groupByDate(dataset.entries);

    expect(grouped.size).toBe(3);
    expect(grouped.get("2026-02-05")?.length).toBe(2);

    for (const [date, entries] of grouped.entries()) {
      expect(entries.every((entry) => entry.fullDate === date)).toBe(true);
    }
  });

  it("getActivityStats returns per-activity counts and mood averages", () => {
    const csv = [
      "full_date,date,weekday,time,mood,activities,note_title,note",
      '2025-01-01,January 1,Wednesday,09:00,bad,"run | walk",,""',
      '2025-01-02,January 2,Thursday,10:00,good,"walk",,""'
    ].join("\n");

    const dataset = parseDaylioCsv(csv, {
      moodScoreMap: {
        bad: 2,
        good: 4
      }
    });

    const stats = getActivityStats(dataset);
    const walk = stats.find((s) => s.activity === "walk");
    const run = stats.find((s) => s.activity === "run");

    expect(walk?.entryCount).toBe(2);
    expect(walk?.moodScoreAverage).toBe(3);
    expect(run?.entryCount).toBe(1);
    expect(run?.moodScoreAverage).toBe(2);
  });
});
