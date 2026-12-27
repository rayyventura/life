import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { fileProblem, fileType } from "@/lib/file-types"
import { createFile } from "@/lib/files"
import { photoStorageReady, removePhotoFiles, storeFile } from "@/lib/photo-store"
import { readFileText } from "@/lib/read-file"

export const dynamic = "force-dynamic"
export const maxDuration = 60

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status })

/** Stores and reads one file for a chat message. It is kept for good once that message is filed. */
export async function POST(req: Request) {
  const session = await auth()
  if (!session?.user?.id) return refuse("Unauthorized", 401)
  const userId = session.user.id
  if (!photoStorageReady()) return refuse("File storage isn't set up yet.", 503)

  const file = (await req.formData().catch(() => null))?.get("file")
  if (!(file instanceof File)) return refuse("No file provided", 400)
  const problem = fileProblem(file)
  const type = fileType(file.name, file.type)
  if (problem || !type) return refuse(problem ?? "That file can't be added.", 400)

  const [url, text] = await Promise.all([
    storeFile(userId, file, type),
    file.arrayBuffer().then((bytes) => readFileText(new Uint8Array(bytes), type)),
  ])
  try {
    const id = await createFile(userId, { kind: type.kind, name: file.name.slice(-200), type: type.type, size: file.size, url, text })
    return NextResponse.json({ id }, { status: 201 })
  } catch (err) {
    await removePhotoFiles([url])
    throw err
  }
}
