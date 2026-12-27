import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { undoAction } from "@/lib/undo"

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const session = await auth()
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const result = await undoAction(session.user.id, params.id)
  return result.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: result.error }, { status: 409 })
}
