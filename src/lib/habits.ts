import { db, ensureSchema } from "./db"
import { currentStreak, type Streak } from "./streaks"
import { generateId } from "./utils"

export interface Habit {
  id: string
  name: string
  times_per_week: number
  dates: string[]
  streak: Streak
}

export async function getHabits(userId: string, today: string): Promise<Habit[]> {
  await ensureSchema()
  const [habits, logs] = await Promise.all([
    db.execute({
      sql: `SELECT id, name, times_per_week FROM habits WHERE user_id = ? AND archived = 0 ORDER BY created_at, id`,
      args: [userId],
    }),
    db.execute({ sql: `SELECT habit_id, date FROM habit_logs WHERE user_id = ? ORDER BY date`, args: [userId] }),
  ])
  const byHabit = new Map<string, string[]>()
  for (const log of logs.rows) {
    const id = String(log.habit_id)
    byHabit.set(id, [...(byHabit.get(id) ?? []), String(log.date)])
  }
  return habits.rows.map((h) => {
    const dates = byHabit.get(String(h.id)) ?? []
    const times = Number(h.times_per_week)
    return { id: String(h.id), name: String(h.name), times_per_week: times, dates, streak: currentStreak(dates, times, today) }
  })
}

export async function createHabit(userId: string, name: string, timesPerWeek: number): Promise<string> {
  await ensureSchema()
  const id = generateId()
  await db.execute({
    sql: `INSERT INTO habits (id, user_id, name, times_per_week) VALUES (?, ?, ?, ?)`,
    args: [id, userId, name, timesPerWeek],
  })
  return id
}

/** Marks a habit done or not done on a date. Returns false if the habit isn't this person's. */
export async function setHabitDone(userId: string, habitId: string, date: string, done: boolean): Promise<boolean> {
  await ensureSchema()
  const owned = await db.execute({ sql: `SELECT 1 FROM habits WHERE id = ? AND user_id = ?`, args: [habitId, userId] })
  if (!owned.rows.length) return false
  await db.execute(
    done
      ? { sql: `INSERT INTO habit_logs (habit_id, user_id, date) VALUES (?, ?, ?) ON CONFLICT DO NOTHING`, args: [habitId, userId, date] }
      : { sql: `DELETE FROM habit_logs WHERE habit_id = ? AND user_id = ? AND date = ?`, args: [habitId, userId, date] }
  )
  return true
}

/** Hides a habit and keeps its history. */
export async function archiveHabit(userId: string, habitId: string): Promise<void> {
  await ensureSchema()
  await db.execute({ sql: `UPDATE habits SET archived = 1 WHERE id = ? AND user_id = ?`, args: [habitId, userId] })
}
