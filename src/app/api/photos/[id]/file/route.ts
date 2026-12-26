import { auth } from "@/auth"
import { getPhoto } from "@/lib/db"
import { isPhotoType, readPhoto } from "@/lib/photo-store"

export const dynamic = "force-dynamic"

/** Serves a photo to its owner only. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const session = await auth()
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 })
  const photo = await getPhoto(session.user.id, params.id)
  const file = photo && (await readPhoto(photo.url))
  if (!file?.stream || !isPhotoType(file.blob.contentType)) return new Response("Not found", { status: 404 })
  return new Response(file.stream, {
    headers: { "Content-Type": file.blob.contentType, "Cache-Control": "private, max-age=3600" },
  })
}
