import { db, ensureSchema } from "./db"
import { GOAL_CATEGORIES, generateId } from "./utils"

export const PAGE_SECTIONS = ["about", "people", ...GOAL_CATEGORIES] as const
export const MAX_PAGE_LENGTH = 6000

export interface PageSummary {
  path: string
  title: string
  description: string
  updated_on: string
}

export interface Page extends PageSummary {
  id: string
  body: string
  version: number
}

/** A path is a section and a short name, like people/ana. */
export function isPagePath(path: string): boolean {
  const [section, name, ...rest] = path.split("/")
  return !rest.length && PAGE_SECTIONS.some((s) => s === section) && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(name ?? "") && name.length <= 60
}

export async function listPages(userId: string): Promise<PageSummary[]> {
  await ensureSchema()
  const result = await db.execute({
    sql: `SELECT path, title, description, updated_on FROM pages WHERE user_id = ? ORDER BY path`,
    args: [userId],
  })
  return result.rows.map((r) => ({ ...r })) as unknown as PageSummary[]
}

export async function getPage(userId: string, path: string): Promise<Page | null> {
  await ensureSchema()
  const result = await db.execute({
    sql: `SELECT id, path, title, description, body, version, updated_on FROM pages WHERE user_id = ? AND path = ?`,
    args: [userId, path],
  })
  return result.rows[0] ? ({ ...result.rows[0] } as unknown as Page) : null
}

export async function searchPages(userId: string, query: string): Promise<PageSummary[]> {
  await ensureSchema()
  const like = `%${query}%`
  const result = await db.execute({
    sql: `SELECT path, title, description, updated_on FROM pages
          WHERE user_id = ? AND (title LIKE ? OR description LIKE ? OR body LIKE ?) ORDER BY updated_on DESC LIMIT 20`,
    args: [userId, like, like, like],
  })
  return result.rows.map((r) => ({ ...r })) as unknown as PageSummary[]
}

/**
 * Writes a whole page. A page that exists is replaced only when `version` is its current one,
 * so nothing is written over without having been read. Returns false otherwise.
 */
export async function writePage(
  userId: string,
  data: { path: string; title: string; description: string; body: string; version?: number },
  today: string
): Promise<boolean> {
  await ensureSchema()
  const { path, title, description, body, version } = data
  const result = await db.execute(
    version === undefined
      ? {
          sql: `INSERT INTO pages (id, user_id, path, title, description, body, updated_on) VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(user_id, path) DO NOTHING`,
          args: [generateId(), userId, path, title, description, body, today],
        }
      : {
          sql: `UPDATE pages SET title = ?, description = ?, body = ?, updated_on = ?, version = version + 1
                WHERE user_id = ? AND path = ? AND version = ?`,
          args: [title, description, body, today, userId, path, version],
        }
  )
  return result.rowsAffected > 0
}

export async function deletePage(userId: string, path: string): Promise<void> {
  await ensureSchema()
  await db.execute({ sql: `DELETE FROM pages WHERE user_id = ? AND path = ?`, args: [userId, path] })
}
