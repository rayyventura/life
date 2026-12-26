import { auth } from "@/auth"
import { createAuthCode, validateAuthorizeRequest } from "@/lib/oauth"

export const dynamic = "force-dynamic"

/** Handles Allow or Cancel on the consent page. Everything is checked again: form fields can't be trusted. */
export async function POST(req: Request) {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host")
  const origin = req.headers.get("origin")
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== host) return new Response("Forbidden", { status: 403 })
  const session = await auth()
  if (!session?.user?.id) return new Response("Sign in first", { status: 401 })

  const form = await req.formData()
  const field = (name: string) => String(form.get(name) ?? "")
  const request = { clientId: field("client_id"), redirectUri: field("redirect_uri"), codeChallenge: field("code_challenge") }
  if (!(await validateAuthorizeRequest(request))) return new Response("Invalid request", { status: 400 })

  const target = new URL(request.redirectUri)
  if (field("decision") === "allow") target.searchParams.set("code", await createAuthCode(session.user.id, request))
  else target.searchParams.set("error", "access_denied")
  if (field("state")) target.searchParams.set("state", field("state"))
  return new Response(null, { status: 303, headers: { Location: target.toString(), "Cache-Control": "no-store" } })
}
