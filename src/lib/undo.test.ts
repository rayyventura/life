import { beforeAll, expect, it } from "vitest"
import * as data from "./db"
import { getHabits } from "./habits"
import { TOOLS } from "./mcp/tools"
import { getPage, listPages } from "./pages"
import { runWithReceipt, undoAction } from "./undo"

const DAY = "2026-01-14"

beforeAll(async () => {
  await data.ensureSchema()
  await data.db.execute("INSERT INTO users (id, email) VALUES ('ana', 'ana@example.com'), ('ben', 'ben@example.com')")
})

async function save(tool: string, args: Record<string, unknown>) {
  const run = () => TOOLS.find((t) => t.name === tool)!.run("ana", args)
  const { result, receipt } = await runWithReceipt("ana", "talk", tool, args, run)
  return { result: result as Record<string, any>, receipt }
}

it("undoes a new record, once, and only for its owner", async () => {
  const { result, receipt } = await save("create_goal", { title: "Run", category: "health" })
  expect(receipt).toMatchObject({ label: "New goal", text: "Run" })
  expect(await undoAction("ben", receipt!.id)).toMatchObject({ ok: false })
  expect(await data.getGoal("ana", result.id)).not.toBeNull()
  expect(await undoAction("ana", receipt!.id)).toEqual({ ok: true })
  expect(await data.getGoal("ana", result.id)).toBeNull()
  expect(await undoAction("ana", receipt!.id)).toEqual({ ok: true })
})

it("puts a journal entry back as it was", async () => {
  await data.upsertJournalEntry("ana", DAY, { body: "Mine", mood: "good" })
  const { receipt } = await save("write_journal", { date: DAY, body: "Misheard", mood: "low" })
  await undoAction("ana", receipt!.id)
  expect(await data.getJournalEntryByDate("ana", DAY)).toMatchObject({ body: "Mine", mood: "good" })
})

it("won't undo over a later change", async () => {
  const { receipt } = await save("write_journal", { date: "2026-01-15", body: "First" })
  await data.upsertJournalEntry("ana", "2026-01-15", { body: "Edited by hand" })
  expect(await undoAction("ana", receipt!.id)).toMatchObject({ ok: false })
  expect(await data.getJournalEntryByDate("ana", "2026-01-15")).toMatchObject({ body: "Edited by hand" })
})

it("won't remove a record that something was added to", async () => {
  const goal = await save("create_goal", { title: "Learn", category: "learning" })
  const step = await save("add_milestone", { goal_id: goal.result.id, title: "Start" })
  expect(await undoAction("ana", goal.receipt!.id)).toMatchObject({ ok: false })
  await undoAction("ana", step.receipt!.id)
  expect(await undoAction("ana", goal.receipt!.id)).toEqual({ ok: true })

  const entry = await save("write_journal", { date: "2026-01-16", body: "Beach" })
  const { id } = (await data.getJournalEntryByDate("ana", "2026-01-16"))!
  await data.createPhoto("ana", { url: "https://x.example/p.jpg", entry_id: id })
  expect(await undoAction("ana", entry.receipt!.id)).toMatchObject({ ok: false })
})

it("undoes ticking and unticking a habit, and gives no receipt when nothing changed", async () => {
  const { result } = await save("create_habit", { name: "Read" })
  const log = (done: boolean) => save("log_habit", { habit_id: result.id, date: DAY, done })
  const dates = async () => (await getHabits("ana", DAY)).find((h) => h.id === result.id)!.dates

  const ticked = await log(true)
  expect((await log(true)).receipt).toBeNull()
  const unticked = await log(false)
  await undoAction("ana", unticked.receipt!.id)
  expect(await dates()).toEqual([DAY])
  await undoAction("ana", ticked.receipt!.id)
  expect(await dates()).toEqual([])
})

it("keeps pages to their owner, and replaces only the version that was read", async () => {
  const page = { path: "people/sam", title: "Sam", description: "A friend", body: "Likes tea" }
  await save("write_page", page)
  await expect(save("write_page", { ...page, body: "Blind" })).rejects.toThrow("read_page")
  const { receipt } = await save("write_page", { ...page, body: "Likes coffee", version: 1 })
  await expect(save("write_page", { ...page, body: "Stale", version: 1 })).rejects.toThrow("read_page")
  await expect(save("write_page", { ...page, path: "../sam" })).rejects.toThrow("path")
  expect(await getPage("ana", "people/sam")).toMatchObject({ body: "Likes coffee", version: 2 })
  expect(await getPage("ben", "people/sam")).toBeNull()
  expect(await listPages("ben")).toEqual([])

  await undoAction("ana", receipt!.id)
  expect(await getPage("ana", "people/sam")).toMatchObject({ body: "Likes tea" })
})
