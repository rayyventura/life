import { del, get, put } from "@vercel/blob"
import { randomUUID } from "node:crypto"

// SVG is left out on purpose: it can carry scripts.
const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif", "image/heic": "heic",
}
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024

export const isPhotoType = (type: string) => type in EXTENSIONS
export const photoStorageReady = () => !!process.env.BLOB_READ_WRITE_TOKEN

export async function storePhoto(userId: string, file: File): Promise<string> {
  const blob = await put(`life-journal/${userId}/${randomUUID()}.${EXTENSIONS[file.type]}`, file, {
    access: "private",
    contentType: file.type,
  })
  return blob.url
}

export function readPhoto(url: string) {
  // Photos from before private storage keep working.
  const access = new URL(url).hostname.includes(".public.") ? "public" : "private"
  return get(url, { access })
}

/** Removes the stored files. A failure is logged and doesn't stop the caller. */
export async function removePhotoFiles(urls: string[]): Promise<void> {
  if (!urls.length || !photoStorageReady()) return
  try {
    await del(urls)
  } catch (e) {
    console.error("Failed to delete photo files:", e)
  }
}
