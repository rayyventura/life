import { empty, json, originOf } from "@/lib/http"
import { handleRpc } from "@/lib/mcp/protocol"
import { SCOPE, verifyAccessToken } from "@/lib/oauth"

export const dynamic = "force-dynamic"

const unauthorized = (req: Request) =>
  json({ error: "invalid_token", error_description: "Connect life and sign in first" }, 401, {
    "WWW-Authenticate": `Bearer resource_metadata="${originOf(req.headers)}/.well-known/oauth-protected-resource", scope="${SCOPE}"`,
  })

export async function POST(req: Request) {
  const token = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1]
  const userId = token ? await verifyAccessToken(token) : null
  if (!userId) return unauthorized(req)

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400)
  }
  const messages = Array.isArray(body) ? body : [body]
  if (messages.length > 20) return json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Too many messages" } }, 400)
  const answers = []
  for (const message of messages) {
    const answer = await handleRpc(message, userId)
    if (answer) answers.push(answer)
  }
  if (!answers.length) return empty(202)
  return json(Array.isArray(body) ? answers : answers[0])
}

/** Every request is answered directly, so there is no stream to open or session to close. */
export function GET(req: Request) {
  return req.headers.has("authorization") ? empty(405, { Allow: "POST" }) : unauthorized(req)
}
export const DELETE = () => empty(405, { Allow: "POST" })
export const OPTIONS = () => empty()
