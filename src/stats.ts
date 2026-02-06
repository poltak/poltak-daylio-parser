import type { ActivityStat, DaylioDataset, DaylioEntry } from "./types.js";

export function groupByDate(entries: DaylioEntry[]): Map<string, DaylioEntry[]> {
  const byDate = new Map<string, DaylioEntry[]>();

  for (const entry of entries) {
    const existing = byDate.get(entry.fullDate);
    if (existing) {
      existing.push(entry);
    } else {
      byDate.set(entry.fullDate, [entry]);
    }
  }

  return byDate;
}

export function getActivityStats(dataset: DaylioDataset): ActivityStat[] {
  const aggregate = new Map<
    string,
    { entryCount: number; moodScoreCount: number; moodScoreTotal: number }
  >();

  for (const entry of dataset.entries) {
    const uniqueActivities = Array.from(new Set(entry.activities));

    for (const activity of uniqueActivities) {
      const current = aggregate.get(activity) ?? {
        entryCount: 0,
        moodScoreCount: 0,
        moodScoreTotal: 0
      };

      current.entryCount += 1;

      if (entry.moodScore !== null) {
        current.moodScoreCount += 1;
        current.moodScoreTotal += entry.moodScore;
      }

      aggregate.set(activity, current);
    }
  }

  const entryTotal = dataset.entries.length;

  return Array.from(aggregate.entries())
    .map(([activity, counts]) => {
      const moodScoreAverage =
        counts.moodScoreCount === 0 ? null : counts.moodScoreTotal / counts.moodScoreCount;

      return {
        activity,
        entryCount: counts.entryCount,
        entryShare: entryTotal === 0 ? 0 : counts.entryCount / entryTotal,
        moodScoreAverage,
        moodScoreCount: counts.moodScoreCount
      };
    })
    .sort((a, b) => b.entryCount - a.entryCount || a.activity.localeCompare(b.activity));
}
