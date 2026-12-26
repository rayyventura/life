import { empty, json } from "@/lib/http"
import { OAuthError, exchangeCode, refreshTokens } from "@/lib/oauth"

export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  try {
    const p = Object.fromEntries(new URLSearchParams(await req.text()))
    if (p.grant_type === "authorization_code") {
      if (!p.code || !p.client_id || !p.redirect_uri || !p.code_verifier) {
        throw new OAuthError("invalid_request", "code, client_id, redirect_uri and code_verifier are required")
      }
      return json(await exchangeCode({ code: p.code, clientId: p.client_id, redirectUri: p.redirect_uri, codeVerifier: p.code_verifier }))
    }
    if (p.grant_type === "refresh_token") {
      if (!p.refresh_token || !p.client_id) throw new OAuthError("invalid_request", "refresh_token and client_id are required")
      return json(await refreshTokens({ refreshToken: p.refresh_token, clientId: p.client_id }))
    }
    throw new OAuthError("unsupported_grant_type", "Use authorization_code or refresh_token")
  } catch (err) {
    if (err instanceof OAuthError) return json({ error: err.code, error_description: err.message }, 400)
    console.error("[oauth] token error", err)
    return json({ error: "server_error" }, 500)
  }
}
export const OPTIONS = () => empty()
