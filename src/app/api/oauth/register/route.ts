import { empty, json } from "@/lib/http"
import { isAllowedRedirectUri, registerClient } from "@/lib/oauth"
import { allowAttempt, clientIp } from "@/lib/rate-limit"

export const dynamic = "force-dynamic"

/** Lets an app such as Claude introduce itself (RFC 7591). It gets no access until someone approves it. */
export async function POST(req: Request) {
  if (!(await allowAttempt(`oauth-register:${clientIp(req.headers)}`, 20, 60 * 60 * 1000))) {
    return json({ error: "temporarily_unavailable", error_description: "Too many attempts" }, 429)
  }
  const body = (await req.json().catch(() => null)) as { redirect_uris?: unknown; client_name?: unknown } | null
  if (!body) return json({ error: "invalid_client_metadata", error_description: "Body must be JSON" }, 400)

  const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris : []
  if (!uris.length || uris.length > 10 || !uris.every((u) => typeof u === "string" && u.length <= 2000 && isAllowedRedirectUri(u))) {
    return json({ error: "invalid_redirect_uri", error_description: "redirect_uris must be https, or http on localhost" }, 400)
  }
  const name = typeof body.client_name === "string" ? body.client_name : null
  return json(
    {
      client_id: await registerClient(uris, name),
      client_name: name ?? undefined,
      redirect_uris: uris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    201
  )
}
export const OPTIONS = () => empty()
