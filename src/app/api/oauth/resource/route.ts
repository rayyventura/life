import { empty, json, originOf } from "@/lib/http"
import { SCOPE } from "@/lib/oauth"

export const dynamic = "force-dynamic"

/** Served at /.well-known/oauth-protected-resource (RFC 9728). */
export function GET(req: Request) {
  const origin = originOf(req.headers)
  return json({
    resource: `${origin}/mcp`,
    authorization_servers: [origin],
    scopes_supported: [SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "life",
  })
}
export const OPTIONS = () => empty()
