import { db, ensureSchema } from "./db"
import { generateId } from "./utils"

export const LEARNING_KINDS = ["book", "course", "topic", "article"] as const
export const LEARNING_STATUSES = ["planned", "in_progress", "done"] as const
export type LearningKind = (typeof LEARNING_KINDS)[number]
export type LearningStatus = (typeof LEARNING_STATUSES)[number]

export interface LearningItem {
  id: string
  title: string
  kind: LearningKind
  status: LearningStatus
  notes: string | null
  completed_on: string | null
}

export async function getLearningItems(userId: string): Promise<LearningItem[]> {
  await ensureSchema()
  const result = await db.execute({
    sql: `SELECT id, title, kind, status, notes, completed_on FROM learning_items WHERE user_id = ? ORDER BY created_at DESC, id`,
    args: [userId],
  })
  return result.rows.map((r) => ({ ...r })) as unknown as LearningItem[]
}

export async function createLearningItem(
  userId: string,
  data: { title: string; kind: LearningKind; status: LearningStatus; notes?: string },
  today: string
): Promise<string> {
  await ensureSchema()
  const id = generateId()
  await db.execute({
    sql: `INSERT INTO learning_items (id, user_id, title, kind, status, notes, completed_on) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    args: [id, userId, data.title, data.kind, data.status, data.notes ?? null, data.status === "done" ? today : null],
  })
  return id
}

/** Returns false if the item isn't this person's. */
export async function updateLearningItem(
  userId: string,
  id: string,
  data: { status?: LearningStatus; notes?: string },
  today: string
): Promise<boolean> {
  await ensureSchema()
  const status = data.status ?? null
  const result = await db.execute({
    sql: `UPDATE learning_items SET
            notes = COALESCE(?, notes),
            completed_on = CASE WHEN ? IS NULL THEN completed_on WHEN ? = 'done' THEN COALESCE(completed_on, ?) ELSE NULL END,
            status = COALESCE(?, status)
          WHERE id = ? AND user_id = ?`,
    args: [data.notes ?? null, status, status, today, status, id, userId],
  })
  return result.rowsAffected > 0
}

export async function deleteLearningItem(userId: string, id: string): Promise<void> {
  await ensureSchema()
  await db.execute({ sql: `DELETE FROM learning_items WHERE id = ? AND user_id = ?`, args: [id, userId] })
}

export interface Achievement {
  id: string
  date: string
  title: string
  story: string | null
  impact: string | null
  skills: string | null
}

export async function getAchievements(userId: string): Promise<Achievement[]> {
  await ensureSchema()
  const result = await db.execute({
    sql: `SELECT id, date, title, story, impact, skills FROM achievements WHERE user_id = ? ORDER BY date DESC, created_at DESC`,
    args: [userId],
  })
  return result.rows.map((r) => ({ ...r })) as unknown as Achievement[]
}

export async function createAchievement(
  userId: string,
  data: { date: string; title: string; story?: string; impact?: string; skills?: string }
): Promise<string> {
  await ensureSchema()
  const id = generateId()
  await db.execute({
    sql: `INSERT INTO achievements (id, user_id, date, title, story, impact, skills) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    args: [id, userId, data.date, data.title, data.story ?? null, data.impact ?? null, data.skills ?? null],
  })
  return id
}

export async function deleteAchievement(userId: string, id: string): Promise<void> {
  await ensureSchema()
  await db.execute({ sql: `DELETE FROM achievements WHERE id = ? AND user_id = ?`, args: [id, userId] })
}
