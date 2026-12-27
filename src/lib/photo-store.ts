import { del, get, put } from "@vercel/blob"
import { randomUUID } from "node:crypto"
import { PHOTO_EXTENSIONS } from "./file-types"

export const isPhotoType = (type: string) => Object.hasOwn(PHOTO_EXTENSIONS, type)
export const photoStorageReady = () => !!process.env.BLOB_READ_WRITE_TOKEN

export async function storeFile(userId: string, file: File, { type, extension }: { type: string; extension: string }): Promise<string> {
  const blob = await put(`life-journal/${userId}/${randomUUID()}.${extension}`, file, { access: "private", contentType: type })
  return blob.url
}

export const storePhoto = (userId: string, file: File) =>
  storeFile(userId, file, { type: file.type, extension: PHOTO_EXTENSIONS[file.type] })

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
