import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { deleteFile, getFile } from "@/lib/files"
import { readPhoto } from "@/lib/photo-store"

export const dynamic = "force-dynamic"

/** Downloads a file, for its owner only. It never opens as a page of this site. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const session = await auth()
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 })
  const file = await getFile(session.user.id, params.id)
  const stored = file && (await readPhoto(file.url))
  if (!stored?.stream) return new Response("Not found", { status: 404 })
  const name = encodeURIComponent(file!.name.toWellFormed()).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
  return new Response(stored.stream, {
    headers: {
      "Content-Type": file!.type,
      "Content-Disposition": `attachment; filename*=UTF-8''${name}`,
      "Cache-Control": "private, no-store",
    },
  })
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const session = await auth()
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  await deleteFile(session.user.id, params.id)
  return NextResponse.json({ ok: true })
}
