import { beforeAll, beforeEach, expect, it, vi } from "vitest"

const del = vi.hoisted(() => vi.fn())
vi.mock("@vercel/blob", () => ({ del, put: vi.fn(), get: vi.fn() }))

import * as data from "./db"
import { fileProblem, fileType } from "./file-types"
import { createFile, deleteFile, getFile, keepFiles, listDocuments } from "./files"
import { TOOLS } from "./mcp/tools"
import { runWithReceipt, undoAction } from "./undo"

const DAY = "2026-01-14"
const HOUR = 60 * 60 * 1000

beforeAll(async () => {
  process.env.BLOB_READ_WRITE_TOKEN = "test"
  await data.ensureSchema()
  await data.db.execute("INSERT INTO users (id, email) VALUES ('ana', 'ana@example.com'), ('ben', 'ben@example.com')")
})
beforeEach(() => del.mockReset())

async function add(kind: "photo" | "document", name: string, text: string | null = "Words", now?: number) {
  const id = await createFile("ana", { kind, name, type: "x/y", size: 5, url: `https://x.example/${name}`, text }, now)
  return (await getFile("ana", id))!
}

async function writeJournal(date: string) {
  const args = { date, title: "Beach", body: "Went to the beach" }
  const run = () => TOOLS.find((t) => t.name === "write_journal")!.run("ana", args)
  return (await runWithReceipt("ana", "talk", "write_journal", args, run)).receipt!
}

it("keeps files to their owner", async () => {
  const file = await add("document", "lease.pdf")
  expect(await getFile("ben", file.id)).toBeNull()
  await deleteFile("ben", file.id)
  await keepFiles("ben", "talk", [], [])
  expect(del).not.toHaveBeenCalled()
  expect(await getFile("ana", file.id)).not.toBeNull()
  await deleteFile("ana", file.id)
  expect(del).toHaveBeenCalledWith([file.url])
})

it("keeps a photo with the journal entry, and a document with a link to it", async () => {
  const photo = await add("photo", "beach.jpg")
  const doc = await add("document", "ticket.pdf", null)
  expect(await listDocuments("ana")).toEqual([])
  const journal = await writeJournal(DAY)
  const receipts = await keepFiles("ana", "talk", [photo, doc], [journal])

  expect(receipts.map((r) => r.label)).toEqual(["Photo", "Document (kept, but not read)"])
  const entry = (await data.getJournalEntryByDate("ana", DAY))!
  expect(await data.getPhoto("ana", photo.id)).toMatchObject({ entry_id: entry.id, url: photo.url })
  expect(await getFile("ana", photo.id)).toBeNull()
  expect(await listDocuments("ana")).toMatchObject([{ id: doc.id, filed_text: "Beach", filed_href: `/journal/${DAY}` }])
  expect(await listDocuments("ben")).toEqual([])

  // The entry can't go while the photo is on it.
  expect(await undoAction("ana", journal.id)).toMatchObject({ ok: false })
  expect(await undoAction("ben", receipts[0].id)).toMatchObject({ ok: false })
  expect(del).not.toHaveBeenCalled()
  for (const r of receipts) expect(await undoAction("ana", r.id)).toEqual({ ok: true })
  expect(del.mock.calls).toEqual([[[photo.url]], [[doc.url]]])
  expect(await data.getPhoto("ana", photo.id)).toBeNull()
  expect(await getFile("ana", doc.id)).toBeNull()
  expect(await undoAction("ana", journal.id)).toEqual({ ok: true })
})

it("keeps a file when nothing else was saved", async () => {
  const doc = await add("document", "notes.txt")
  await keepFiles("ana", "talk", [doc], [])
  expect(await getFile("ana", doc.id)).toMatchObject({ filed: 1, filed_href: null })
})

it("clears uploads that were never sent, and nothing that was kept", async () => {
  const start = Date.now()
  const kept = await add("document", "kept.txt", "Words", start)
  await keepFiles("ana", "talk", [kept], [])
  const unsent = await add("document", "unsent.txt", "Words", start)
  await add("document", "soon.txt", "Words", start + 23 * HOUR)
  expect(await getFile("ana", unsent.id)).not.toBeNull()
  await add("document", "later.txt", "Words", start + 25 * HOUR)
  expect(await getFile("ana", unsent.id)).toBeNull()
  expect(await getFile("ana", kept.id)).not.toBeNull()
  expect(del).toHaveBeenCalledWith([unsent.url])
})

it("accepts photos and documents only", () => {
  expect(fileType("a.PDF", "")).toMatchObject({ kind: "document", type: "application/pdf" })
  expect(fileType("a", "image/png")).toMatchObject({ kind: "photo", extension: "png" })
  for (const [name, type] of [["a.svg", "image/svg+xml"], ["a.html", "text/html"], ["constructor", "constructor"], ["pdf.exe", ""]]) {
    expect(fileType(name, type)).toBeNull()
  }
  expect(fileProblem({ name: "a.pdf", type: "", size: 5 * 1024 * 1024 })).toContain("too big")
  expect(fileProblem({ name: "a.pdf", type: "", size: 10 })).toBeNull()
})
