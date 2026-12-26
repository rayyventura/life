import { db, ensureSchema } from "./db"

/** Counts one attempt. Returns false once there were more than `max` in the window. */
export async function allowAttempt(key: string, max: number, windowMs: number): Promise<boolean> {
  await ensureSchema()
  const now = Date.now()
  const result = await db.execute({
    sql: `INSERT INTO rate_limits (key, count, resets_at) VALUES (?, 1, ?)
          ON CONFLICT(key) DO UPDATE SET
            count = CASE WHEN resets_at <= ? THEN 1 ELSE count + 1 END,
            resets_at = CASE WHEN resets_at <= ? THEN excluded.resets_at ELSE resets_at END
          RETURNING count`,
    args: [key, now + windowMs, now, now],
  })
  return Number(result.rows[0].count) <= max
}

export async function clearAttempts(key: string): Promise<void> {
  await db.batch([
    { sql: `DELETE FROM rate_limits WHERE key = ?`, args: [key] },
    { sql: `DELETE FROM rate_limits WHERE resets_at <= ?`, args: [Date.now()] },
  ])
}

export function clientIp(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown"
}
