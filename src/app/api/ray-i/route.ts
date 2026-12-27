import { NextResponse } from "next/server"
import { claimRayIRequest, isRayIBridge, reportRayIStart } from "@/lib/ray-i"

export const dynamic = "force-dynamic"

const short = (value: unknown, max: number) => (typeof value === "string" && value ? value.slice(0, max) : undefined)

/** For scripts/ray-i-bridge.mjs. Without an id it hands over the next request. With one it records how starting went. */
export async function POST(req: Request) {
  if (!isRayIBridge(req.headers.get("authorization"))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const body = (await req.json().catch(() => ({}))) as { id?: unknown; link?: unknown; error?: unknown } | null
  const id = short(body?.id, 100)
  if (!id) return NextResponse.json({ request: await claimRayIRequest() })
  await reportRayIStart(id, { link: short(body?.link, 500), error: short(body?.error, 500) })
  return NextResponse.json({ ok: true })
}
