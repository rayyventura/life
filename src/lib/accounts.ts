import { createHash, timingSafeEqual } from "node:crypto"
import { db, ensureSchema, getUserByEmail } from "./db"
import { hashPassword, verifyPassword } from "./password"
import { allowAttempt, clearAttempts } from "./rate-limit"
import { generateId } from "./utils"

export const MIN_PASSWORD_LENGTH = 12
const MAX_PASSWORD_LENGTH = 200
const WINDOW_MS = 15 * 60 * 1000

export interface AccountUser {
  id: string
  email: string
  name: string
}

const normalizeEmail = (email: string) => email.trim().toLowerCase()

function sameText(a: string, b: string): boolean {
  const digest = (s: string) => createHash("sha256").update(s).digest()
  return timingSafeEqual(digest(a), digest(b))
}

export type RegisterResult = { ok: true; user: AccountUser } | { ok: false; error: string }

/**
 * Creates an account. Needs the private REGISTRATION_CODE; with none set, registration is closed.
 * An email that is already known but has no password keeps its id, and so its entries.
 */
export async function registerAccount(
  input: { name: string; email: string; password: string; code: string },
  ip: string
): Promise<RegisterResult> {
  const expected = process.env.REGISTRATION_CODE
  if (!expected) return { ok: false, error: "Registration is closed." }
  if (!(await allowAttempt(`register:${ip}`, 10, WINDOW_MS))) {
    return { ok: false, error: "Too many attempts. Try again in 15 minutes." }
  }
  if (!sameText(input.code.trim(), expected)) return { ok: false, error: "That registration code is not right." }

  const email = normalizeEmail(input.email)
  const name = input.name.trim().slice(0, 100)
  if (!name) return { ok: false, error: "Enter your name." }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "Enter a valid email." }
  if (input.password.length < MIN_PASSWORD_LENGTH || input.password.length > MAX_PASSWORD_LENGTH) {
    return { ok: false, error: `Use a password of at least ${MIN_PASSWORD_LENGTH} characters.` }
  }

  await ensureSchema()
  const passwordHash = await hashPassword(input.password)
  await db.execute({
    sql: `INSERT INTO users (id, email, name, image) VALUES (?, ?, ?, '') ON CONFLICT(email) DO NOTHING`,
    args: [generateId(), email, name],
  })
  const id = String((await getUserByEmail(email))!.id)
  const created = await db.execute({
    sql: `INSERT INTO credentials (user_id, password_hash) VALUES (?, ?) ON CONFLICT(user_id) DO NOTHING`,
    args: [id, passwordHash],
  })
  if (created.rowsAffected === 0) return { ok: false, error: "This email already has an account. Sign in instead." }
  await db.execute({ sql: `UPDATE users SET name = ? WHERE id = ?`, args: [name, id] })
  return { ok: true, user: { id, email, name } }
}

let decoyHash: Promise<string> | undefined

/** Checks an email and password. Returns null for any failure, without saying which. */
export async function authenticate(rawEmail: string, password: string, ip: string): Promise<AccountUser | null> {
  const email = normalizeEmail(rawEmail)
  if (!email || email.length > 254 || !password || password.length > MAX_PASSWORD_LENGTH) return null
  const here = `login:${email}:${ip}`
  const everywhere = `login:${email}`
  if (!(await allowAttempt(here, 8, WINDOW_MS))) return null
  if (!(await allowAttempt(everywhere, 50, WINDOW_MS))) return null

  const result = await db.execute({
    sql: `SELECT u.id, u.email, u.name, c.password_hash FROM users u JOIN credentials c ON c.user_id = u.id WHERE u.email = ?`,
    args: [email],
  })
  const row = result.rows[0]
  // Do the same work for unknown emails, so timing doesn't reveal who has an account.
  const hash = row ? String(row.password_hash) : await (decoyHash ??= hashPassword("decoy"))
  const matches = await verifyPassword(password, hash)
  if (!row || !matches) return null

  await clearAttempts(here)
  await clearAttempts(everywhere)
  return { id: String(row.id), email: String(row.email), name: String(row.name ?? "") }
}
