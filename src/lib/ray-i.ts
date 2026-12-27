import { createHash, createHmac, timingSafeEqual } from "node:crypto"
import { db, ensureSchema } from "./db"
import { generateId } from "./utils"

/** Time to press Undo before the Mac may collect a request. */
export const UNDO_WINDOW_MS = 30_000

export type RayIStatus = "waiting" | "started" | "done" | "failed"

export interface RayIRequest {
  id: string
  request: string
  status: RayIStatus
  link: string | null
  result: string | null
  created_at: number
}

const FIELDS = "id, request, status, link, result, created_at"

function token(): string | null {
  const value = process.env.RAY_I_TOKEN ?? ""
  return value.length >= 32 ? value : null
}

const ownerEmail = () => (process.env.RAY_I_EMAIL ?? "").trim().toLowerCase()

/** Ray-I works on one person's computer, so only that person's account may send it jobs. */
export function canAskRayI(email: string | null | undefined): boolean {
  return !!token() && !!ownerEmail() && email?.toLowerCase() === ownerEmail()
}

export function isRayIBridge(authorization: string | null): boolean {
  const expected = token()
  const given = authorization?.match(/^Bearer\s+(\S+)$/i)?.[1]
  if (!expected || !given) return false
  const digest = (s: string) => createHash("sha256").update(s).digest()
  return timingSafeEqual(digest(given), digest(expected))
}

/** Lets the bridge refuse a request that was put in the database without the token. */
const sign = (key: string, id: string, request: string) => createHmac("sha256", key).update(`${id}\n${request}`).digest("hex")

export async function createRayIRequest(userId: string, request: string): Promise<string> {
  const key = token()
  if (!key) throw new Error("Ray-I isn't connected")
  await ensureSchema()
  const id = generateId()
  await db.execute({
    sql: `INSERT INTO ray_i_requests (id, user_id, request, signature, created_at) VALUES (?, ?, ?, ?, ?)`,
    args: [id, userId, request, sign(key, id, request), Date.now()],
  })
  return id
}

export async function listRayIRequests(userId: string, limit = 10): Promise<RayIRequest[]> {
  await ensureSchema()
  const result = await db.execute({
    sql: `SELECT ${FIELDS} FROM ray_i_requests WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`,
    args: [userId, limit],
  })
  return result.rows.map((r) => ({ ...r })) as unknown as RayIRequest[]
}

/** Hands the oldest waiting request to the bridge, once. */
export async function claimRayIRequest(now = Date.now()): Promise<{ id: string; request: string; signature: string } | null> {
  await ensureSchema()
  const result = await db.execute({
    sql: `UPDATE ray_i_requests SET status = 'started' WHERE id = (
            SELECT r.id FROM ray_i_requests r JOIN users u ON u.id = r.user_id
            WHERE r.status = 'waiting' AND u.email = ? AND r.created_at <= ? ORDER BY r.created_at LIMIT 1
          ) AND status = 'waiting' RETURNING id, request, signature`,
    args: [ownerEmail(), now - UNDO_WINDOW_MS],
  })
  return result.rows[0] ? ({ ...result.rows[0] } as unknown as { id: string; request: string; signature: string }) : null
}

export async function reportRayIStart(id: string, outcome: { link?: string; error?: string }): Promise<void> {
  await ensureSchema()
  await db.execute({
    sql: `UPDATE ray_i_requests SET status = ?, link = ?, result = ? WHERE id = ? AND status = 'started'`,
    args: [outcome.error ? "failed" : "started", outcome.link ?? null, outcome.error ?? null, id],
  })
}

/** Returns false if the request isn't this person's, or never started. */
export async function finishRayIRequest(userId: string, id: string, result: string): Promise<boolean> {
  await ensureSchema()
  const updated = await db.execute({
    sql: `UPDATE ray_i_requests SET status = 'done', result = ? WHERE id = ? AND user_id = ? AND status IN ('started', 'done')`,
    args: [result, id, userId],
  })
  return updated.rowsAffected > 0
}
