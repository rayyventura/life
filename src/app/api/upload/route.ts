import { auth } from "@/auth"
import { NextResponse } from "next/server"
import { createPhoto, getGoal, getJournalEntry } from "@/lib/db"
import { MAX_FILE_BYTES } from "@/lib/file-types"
import { isPhotoType, photoStorageReady, storePhoto } from "@/lib/photo-store"

export const dynamic = "force-dynamic"

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status })

export async function POST(req: Request) {
  const session = await auth()
  if (!session?.user?.id) return refuse("Unauthorized", 401)
  const userId = session.user.id
  if (!photoStorageReady()) return refuse("Photo storage isn't set up yet.", 503)

  const formData = await req.formData()
  const text = (name: string) => {
    const value = formData.get(name)
    return typeof value === "string" && value ? value : undefined
  }
  const file = formData.get("file")
  if (!(file instanceof File)) return refuse("No file provided", 400)
  if (!isPhotoType(file.type)) return refuse("Use a JPEG, PNG, WebP, GIF, AVIF or HEIC image.", 400)
  if (file.size > MAX_FILE_BYTES) return refuse("Photos can be up to 4 MB.", 413)

  const entry_id = text("entry_id")
  const goal_id = text("goal_id")
  if (entry_id && !(await getJournalEntry(userId, entry_id))) return refuse("Journal entry not found", 404)
  if (goal_id && !(await getGoal(userId, goal_id))) return refuse("Goal not found", 404)

  const url = await storePhoto(userId, file)
  const photo = await createPhoto(userId, { url, entry_id, goal_id, caption: text("caption") })
  return NextResponse.json({ photo }, { status: 201 })
}
