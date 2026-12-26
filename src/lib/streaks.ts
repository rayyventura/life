import { addDays, weekStart } from "./dates"

export interface Streak {
  count: number
  unit: "day" | "week"
}

/**
 * Daily habits count days in a row; others count weeks in a row that reached the target.
 * The current day or week only ever adds to a streak: it can't break one before it is over.
 */
export function currentStreak(dates: string[], timesPerWeek: number, today: string): Streak {
  const done = new Set(dates.filter((d) => d <= today))
  if (timesPerWeek >= 7) {
    let day = done.has(today) ? today : addDays(today, -1)
    let count = 0
    while (done.has(day)) {
      count++
      day = addDays(day, -1)
    }
    return { count, unit: "day" }
  }

  const perWeek = new Map<string, number>()
  for (const d of done) perWeek.set(weekStart(d), (perWeek.get(weekStart(d)) ?? 0) + 1)
  const reached = (week: string) => (perWeek.get(week) ?? 0) >= timesPerWeek
  let week = weekStart(today)
  let count = reached(week) ? 1 : 0
  week = addDays(week, -7)
  while (reached(week)) {
    count++
    week = addDays(week, -7)
  }
  return { count, unit: "week" }
}
