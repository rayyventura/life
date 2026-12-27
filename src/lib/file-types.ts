// Shared with the browser, so nothing here may use Node-only code.

/** Vercel refuses requests above 4.5 MB. */
export const MAX_FILE_BYTES = 4 * 1024 * 1024
export const MAX_FILES = 5

// SVG is left out on purpose: it can carry scripts.
export const PHOTO_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif", "image/heic": "heic",
}

const DOCUMENT_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
}

/** HEIC is left out, because iPhones then send a JPEG, which the AI can read. */
export const ACCEPTED_FILES = ["image/jpeg", "image/png", "image/webp", "image/gif", ...Object.keys(DOCUMENT_TYPES).map((e) => `.${e}`)].join(",")

export type FileKind = "photo" | "document"
export interface FileType { kind: FileKind; type: string; extension: string }

/** Browsers disagree on the type of a document, so its name decides. Null when it isn't supported. */
export function fileType(name: string, type: string): FileType | null {
  if (Object.hasOwn(PHOTO_EXTENSIONS, type)) return { kind: "photo", type, extension: PHOTO_EXTENSIONS[type] }
  const extension = name.split(".").pop()!.toLowerCase()
  if (!Object.hasOwn(DOCUMENT_TYPES, extension)) return null
  return { kind: "document", type: DOCUMENT_TYPES[extension], extension }
}

/** What is wrong with a file, or null when it can be added. */
export function fileProblem(file: { name: string; type: string; size: number }): string | null {
  if (!fileType(file.name, file.type)) return `${file.name} can't be added. Use a photo, PDF, Word (.docx), text, Markdown or CSV file.`
  if (!file.size) return `${file.name} is empty.`
  if (file.size > MAX_FILE_BYTES) return `${file.name} is too big. Files can be up to 4 MB.`
  return null
}
