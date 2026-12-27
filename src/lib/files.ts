import type { InStatement } from "@libsql/client"
import { db, ensureSchema } from "./db"
import type { FileKind } from "./file-types"
import { removePhotoFiles } from "./photo-store"
import { receiptForNew, type Receipt } from "./undo"
import { generateId } from "./utils"

export interface StoredFile {
  id: string
  kind: FileKind
  name: string
  type: string
  size: number
  url: string
  /** What the AI could read in it. */
  text: string | null
  filed: number
  filed_text: string | null
  filed_href: string | null
  created_at: number
}

const FIELDS = "id, kind, name, type, size, url, text, filed, filed_text, filed_href, created_at"
/** Files uploaded for a message that was never sent are removed after this. */
const KEEP_UNSENT_MS = 24 * 60 * 60 * 1000

/** Holds an upload until the message it belongs to is filed. */
export async function createFile(
  userId: string,
  data: Pick<StoredFile, "kind" | "name" | "type" | "size" | "url" | "text">,
  now = Date.now()
): Promise<string> {
  await ensureSchema()
  const unsent = await db.execute({
    sql: `DELETE FROM files WHERE user_id = ? AND filed = 0 AND created_at < ? RETURNING url`,
    args: [userId, now - KEEP_UNSENT_MS],
  })
  await removePhotoFiles(unsent.rows.map((r) => String(r.url)))
  const id = generateId()
  await db.execute({
    sql: `INSERT INTO files (id, user_id, kind, name, type, size, url, text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [id, userId, data.kind, data.name, data.type, data.size, data.url, data.text, now],
  })
  return id
}

export async function getFile(userId: string, id: string): Promise<StoredFile | null> {
  await ensureSchema()
  const result = await db.execute({ sql: `SELECT ${FIELDS} FROM files WHERE id = ? AND user_id = ?`, args: [id, userId] })
  return (result.rows[0] as unknown as StoredFile) ?? null
}

export async function listDocuments(userId: string): Promise<StoredFile[]> {
  await ensureSchema()
  const result = await db.execute({
    sql: `SELECT ${FIELDS} FROM files WHERE user_id = ? AND filed = 1 ORDER BY created_at DESC`,
    args: [userId],
  })
  return result.rows.map((r) => ({ ...r })) as unknown as StoredFile[]
}

export async function deleteFile(userId: string, id: string): Promise<void> {
  await ensureSchema()
  const deleted = await db.execute({ sql: `DELETE FROM files WHERE id = ? AND user_id = ? RETURNING url`, args: [id, userId] })
  await removePhotoFiles(deleted.rows.map((r) => String(r.url)))
}

/** Keeps a message's files with what the message was filed under. Photos join the gallery, under the same id. */
export async function keepFiles(userId: string, conversationId: string, files: StoredFile[], saved: Receipt[]): Promise<Receipt[]> {
  if (!files.length) return []
  await ensureSchema()
  const actions = await db.execute({
    sql: `SELECT target FROM agent_actions WHERE user_id = ? AND id IN (${saved.map(() => "?").join(", ")})`,
    args: [userId, ...saved.map((s) => s.id)],
  })
  const targets = actions.rows.map((r) => JSON.parse(String(r.target)) as { table: string; key: { id?: string } })
  const savedIn = (table: string) => targets.find((t) => t.table === table)?.key.id ?? null
  const entryId = savedIn("journal_entries")
  const goalId = entryId ? null : savedIn("goals")

  await db.batch(
    files.flatMap((f): InStatement[] =>
      f.kind === "photo"
        ? [
            {
              sql: `INSERT INTO photos (id, user_id, entry_id, goal_id, url) SELECT id, user_id, ?, ?, url FROM files WHERE id = ? AND user_id = ?`,
              args: [entryId, goalId, f.id, userId],
            },
            { sql: `DELETE FROM files WHERE id = ? AND user_id = ?`, args: [f.id, userId] },
          ]
        : [
            {
              sql: `UPDATE files SET filed = 1, filed_text = ?, filed_href = ? WHERE id = ? AND user_id = ?`,
              args: [saved[0]?.text || null, saved[0]?.href ?? null, f.id, userId],
            },
          ]
    )
  )
  const receipts: Receipt[] = []
  for (const f of files) {
    const label = `${f.kind === "photo" ? "Photo" : "Document"}${f.text ? "" : " (kept, but not read)"}`
    receipts.push(await receiptForNew(userId, conversationId, label, f.name, f.kind === "photo" ? "photos" : "files", f.id))
  }
  return receipts
}
