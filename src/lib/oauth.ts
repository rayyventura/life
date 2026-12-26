import { createHash, randomBytes, randomUUID } from "node:crypto"
import { db, ensureSchema } from "./db"

/**
 * A small OAuth 2.1 server for the MCP connector, adapted from fintrack.
 * Public clients only, PKCE S256 required, short-lived access tokens, rotating
 * refresh tokens. Only token hashes are stored.
 */

export const SCOPE = "life"
const CODE_TTL_MS = 5 * 60 * 1000
const ACCESS_TTL_S = 60 * 60
const REFRESH_TTL_MS = 90 * 24 * 60 * 60 * 1000

const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url")
export const sha256 = (input: string) => createHash("sha256").update(input).digest("base64url")

export class OAuthError extends Error {
  constructor(public code: "invalid_request" | "invalid_grant" | "unsupported_grant_type", message: string) {
    super(message)
  }
}

/** Redirect addresses must be https, or http on this computer for local tools. */
export function isAllowedRedirectUri(uri: string): boolean {
  try {
    const u = new URL(uri)
    if (u.hash || u.username || u.password) return false
    return u.protocol === "https:" || (u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname))
  } catch {
    return false
  }
}

export interface OAuthClient {
  clientId: string
  clientName: string | null
  redirectUris: string[]
}

export async function registerClient(redirectUris: string[], clientName: string | null): Promise<string> {
  await ensureSchema()
  const clientId = `life_${randomToken(18)}`
  await db.execute({
    sql: `INSERT INTO oauth_clients (client_id, client_name, redirect_uris, created_at) VALUES (?, ?, ?, ?)`,
    args: [clientId, clientName?.slice(0, 100) || null, JSON.stringify(redirectUris), Date.now()],
  })
  return clientId
}

export async function getClient(clientId: string): Promise<OAuthClient | null> {
  await ensureSchema()
  const result = await db.execute({ sql: `SELECT * FROM oauth_clients WHERE client_id = ?`, args: [clientId] })
  const row = result.rows[0]
  if (!row) return null
  return {
    clientId: String(row.client_id),
    clientName: row.client_name ? String(row.client_name) : null,
    redirectUris: JSON.parse(String(row.redirect_uris)),
  }
}

export interface AuthorizeRequest {
  clientId: string
  redirectUri: string
  codeChallenge: string
}

/** The client if the request can be trusted, else null. Never redirect to the address in a bad request. */
export async function validateAuthorizeRequest(r: AuthorizeRequest): Promise<OAuthClient | null> {
  const client = r.clientId ? await getClient(r.clientId) : null
  if (!client?.redirectUris.includes(r.redirectUri)) return null
  return /^[A-Za-z0-9_-]{43}$/.test(r.codeChallenge) ? client : null
}

export async function createAuthCode(userId: string, r: AuthorizeRequest): Promise<string> {
  const code = randomToken()
  const now = Date.now()
  await db.batch([
    { sql: `DELETE FROM oauth_codes WHERE expires_at < ?`, args: [now] },
    { sql: `DELETE FROM oauth_tokens WHERE expires_at < ?`, args: [now] },
    {
      sql: `INSERT INTO oauth_codes (code_hash, client_id, user_id, redirect_uri, code_challenge, expires_at) VALUES (?, ?, ?, ?, ?, ?)`,
      args: [sha256(code), r.clientId, userId, r.redirectUri, r.codeChallenge, now + CODE_TTL_MS],
    },
  ])
  return code
}

async function issueTokens(grantId: string, clientId: string, userId: string) {
  const access = randomToken()
  const refresh = randomToken()
  const now = Date.now()
  const insert = (token: string, kind: string, expiresAt: number) => ({
    sql: `INSERT INTO oauth_tokens (token_hash, kind, grant_id, client_id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    args: [sha256(token), kind, grantId, clientId, userId, expiresAt, now],
  })
  await db.batch([
    insert(access, "access", now + ACCESS_TTL_S * 1000),
    insert(refresh, "refresh", now + REFRESH_TTL_MS),
  ])
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL_S, refresh_token: refresh, scope: SCOPE }
}

/** Swaps a code for tokens. A code works once, even when the attempt fails. */
export async function exchangeCode(input: { code: string; clientId: string; redirectUri: string; codeVerifier: string }) {
  await ensureSchema()
  const result = await db.execute({
    sql: `DELETE FROM oauth_codes WHERE code_hash = ? RETURNING client_id, user_id, redirect_uri, code_challenge, expires_at`,
    args: [sha256(input.code)],
  })
  const row = result.rows[0]
  if (!row || Number(row.expires_at) < Date.now()) throw new OAuthError("invalid_grant", "Code is invalid or expired")
  if (row.client_id !== input.clientId) throw new OAuthError("invalid_grant", "Code was issued to another client")
  if (row.redirect_uri !== input.redirectUri) throw new OAuthError("invalid_grant", "redirect_uri does not match")
  if (sha256(input.codeVerifier) !== row.code_challenge) throw new OAuthError("invalid_grant", "PKCE verification failed")
  return issueTokens(randomUUID(), String(row.client_id), String(row.user_id))
}

const revokeGrant = (grantId: string) =>
  db.execute({
    sql: `UPDATE oauth_tokens SET revoked_at = ? WHERE grant_id = ? AND revoked_at IS NULL`,
    args: [Date.now(), grantId],
  })

/** Swaps a refresh token for new tokens. Using an old one again cuts off the whole connection. */
export async function refreshTokens(input: { refreshToken: string; clientId: string }) {
  await ensureSchema()
  const hash = sha256(input.refreshToken)
  const found = await db.execute({
    sql: `SELECT client_id, user_id, grant_id, expires_at FROM oauth_tokens WHERE token_hash = ? AND kind = 'refresh'`,
    args: [hash],
  })
  const row = found.rows[0]
  if (!row || row.client_id !== input.clientId) throw new OAuthError("invalid_grant", "Refresh token is invalid")
  if (Number(row.expires_at) < Date.now()) throw new OAuthError("invalid_grant", "Refresh token expired")
  const claimed = await db.execute({
    sql: `UPDATE oauth_tokens SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL`,
    args: [Date.now(), hash],
  })
  if (claimed.rowsAffected === 0) {
    await revokeGrant(String(row.grant_id))
    throw new OAuthError("invalid_grant", "Refresh token was already used")
  }
  return issueTokens(String(row.grant_id), String(row.client_id), String(row.user_id))
}

/** The user an access token acts for, or null. */
export async function verifyAccessToken(token: string): Promise<string | null> {
  if (!token || token.length > 200) return null
  await ensureSchema()
  const now = Date.now()
  const result = await db.execute({
    sql: `UPDATE oauth_tokens SET last_used_at = ?
          WHERE token_hash = ? AND kind = 'access' AND revoked_at IS NULL AND expires_at > ? RETURNING user_id`,
    args: [now, sha256(token), now],
  })
  return result.rows[0] ? String(result.rows[0].user_id) : null
}

export async function listConnections(userId: string) {
  await ensureSchema()
  const result = await db.execute({
    sql: `SELECT t.grant_id, c.client_name, MIN(t.created_at) AS connected_at, MAX(t.last_used_at) AS last_used_at
          FROM oauth_tokens t JOIN oauth_clients c ON c.client_id = t.client_id
          WHERE t.user_id = ?
          GROUP BY t.grant_id, c.client_name
          HAVING SUM(CASE WHEN t.kind = 'refresh' AND t.revoked_at IS NULL AND t.expires_at > ? THEN 1 ELSE 0 END) > 0
          ORDER BY connected_at DESC`,
    args: [userId, Date.now()],
  })
  return result.rows.map((r) => ({
    grantId: String(r.grant_id),
    name: r.client_name ? String(r.client_name) : "An app",
    connectedAt: Number(r.connected_at),
    lastUsedAt: r.last_used_at ? Number(r.last_used_at) : null,
  }))
}

export async function revokeConnection(userId: string, grantId: string): Promise<void> {
  await ensureSchema()
  await db.execute({
    sql: `UPDATE oauth_tokens SET revoked_at = ? WHERE grant_id = ? AND user_id = ? AND revoked_at IS NULL`,
    args: [Date.now(), grantId, userId],
  })
}
