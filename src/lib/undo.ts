import type { InValue } from "@libsql/client"
import { today } from "./dates"
import { db, ensureSchema, getJournalEntryByDate } from "./db"
import { getPage } from "./pages"
import { removePhotoFiles } from "./photo-store"
import { generateId } from "./utils"

export interface Receipt {
  id: string
  label: string
  text: string
  /** Where it can be seen in life. */
  href?: string
}

type Args = Record<string, unknown>
type Row = Record<string, InValue>
type Target = { table: Table; key: Record<string, string> }

/** Tables the chat writes to, with the rows elsewhere that belong to one of theirs. */
const CHILDREN = {
  goals: [["milestones", "goal_id"], ["photos", "goal_id"]],
  milestones: [],
  journal_entries: [["photos", "entry_id"]],
  relationship_entries: [],
  habits: [["habit_logs", "habit_id"]],
  habit_logs: [],
  learning_items: [],
  achievements: [],
  pages: [],
  ray_i_requests: [],
  photos: [],
  files: [],
} as const satisfies Record<string, ReadonlyArray<readonly [string, string]>>
type Table = keyof typeof CHILDREN

const byId = (table: Table, id: unknown): Target | null => (typeof id === "string" ? { table, key: { id } } : null)
const day = (args: Args) => (typeof args.date === "string" && args.date.trim()) || today()

interface Change {
  label: string
  /** The row a call writes to. A new row is only known from the result. */
  target: (userId: string, args: Args, result?: Args) => Target | null | Promise<Target | null>
}

const CHANGES: Record<string, Change> = {
  create_goal: { label: "New goal", target: (_, __, r) => byId("goals", r?.id) },
  update_goal: { label: "Goal updated", target: (_, a) => byId("goals", a.goal_id) },
  add_milestone: { label: "New step", target: (_, __, r) => byId("milestones", r?.id) },
  set_milestone_done: { label: "Step updated", target: (_, a) => byId("milestones", a.milestone_id) },
  write_journal: {
    label: "Journal",
    target: async (userId, a) => byId("journal_entries", (await getJournalEntryByDate(userId, day(a)))?.id),
  },
  add_relationship_note: { label: "Note about", target: (_, __, r) => byId("relationship_entries", r?.id) },
  create_habit: { label: "New habit", target: (_, __, r) => byId("habits", r?.id) },
  log_habit: {
    label: "Habit",
    target: (_, a) => (typeof a.habit_id === "string" ? { table: "habit_logs", key: { habit_id: a.habit_id, date: day(a) } } : null),
  },
  add_learning: { label: "Learning", target: (_, __, r) => byId("learning_items", r?.id) },
  update_learning: { label: "Learning updated", target: (_, a) => byId("learning_items", a.item_id) },
  add_achievement: { label: "Achievement", target: (_, __, r) => byId("achievements", r?.id) },
  write_page: {
    label: "Page",
    target: async (userId, a) => byId("pages", typeof a.path === "string" ? (await getPage(userId, a.path.trim()))?.id : null),
  },
  ask_ray_i: { label: "Sent to Ray-I", target: (_, __, r) => byId("ray_i_requests", r?.id) },
}

export const canUndo = (tool: string) => tool in CHANGES

function where(userId: string, { key }: Target) {
  const columns = Object.keys(key)
  return { sql: `user_id = ? AND ${columns.map((c) => `${c} = ?`).join(" AND ")}`, args: [userId, ...columns.map((c) => key[c])] }
}

async function snapshot(userId: string, target: Target): Promise<Row | null> {
  const { sql, args } = where(userId, target)
  const result = await db.execute({ sql: `SELECT * FROM ${target.table} WHERE ${sql}`, args })
  return result.rows[0] ? ({ ...result.rows[0] } as Row) : null
}

const same = (a: Row | null, b: Row | null) => JSON.stringify(a) === JSON.stringify(b)

/** The page a row is shown on. Lists mark each row with its id, so the browser can jump to it. */
function hrefFor({ table, key }: Target, row: Row | null): string | undefined {
  switch (table) {
    case "goals": return `/goals#${key.id}`
    case "milestones": return row ? `/goals#${row.goal_id}` : undefined
    case "journal_entries": return row ? `/journal/${row.date}` : undefined
    case "relationship_entries": return `/insights#${key.id}`
    case "habits": return `/habits#${key.id}`
    case "habit_logs": return `/habits#${key.habit_id}`
    case "learning_items": return `/learning#${key.id}`
    case "achievements": return `/achievements#${key.id}`
    case "pages": return row ? `/knowledge/${row.path}` : undefined
    case "ray_i_requests": return `/#${key.id}`
    case "photos":
    case "files": return `/gallery#${key.id}`
  }
}

function summary(tool: string, row: Row | null, result: Args): string {
  if (tool === "write_journal") return String(row?.title ?? row?.date ?? "")
  if (tool === "log_habit") return `${result.name}, ${result.date}${row ? "" : " (not done)"}`
  return String(row?.title ?? row?.name ?? row?.person ?? row?.request ?? "").slice(0, 200)
}

/** Runs a change and keeps what is needed to undo it. The receipt is null when nothing changed. */
export async function runWithReceipt(
  userId: string,
  conversationId: string,
  tool: string,
  args: Args,
  run: () => Promise<unknown>
): Promise<{ result: unknown; receipt: Receipt | null }> {
  await ensureSchema()
  const change = CHANGES[tool]
  const known = await change.target(userId, args)
  const before = known && (await snapshot(userId, known))
  const result = await run()
  const details = result as Args
  const target = await change.target(userId, args, details)
  const after = target && (await snapshot(userId, target))
  if (!target || same(before, after)) return { result, receipt: null }

  return { result, receipt: await saveReceipt(userId, conversationId, change.label, summary(tool, after, details), target, before, after) }
}

/** The receipt for a row that was just added without a tool. */
export async function receiptForNew(
  userId: string, conversationId: string, label: string, text: string, table: Table, id: string
): Promise<Receipt> {
  const target = { table, key: { id } }
  return saveReceipt(userId, conversationId, label, text, target, null, await snapshot(userId, target))
}

async function saveReceipt(
  userId: string, conversationId: string, label: string, text: string, target: Target, before: Row | null, after: Row | null
): Promise<Receipt> {
  const receipt = { id: generateId(), label, text, href: hrefFor(target, after) }
  await db.execute({
    sql: `INSERT INTO agent_actions (id, user_id, conversation_id, label, text, target, before_row, after_row, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      receipt.id, userId, conversationId, receipt.label, receipt.text, JSON.stringify(target),
      before && JSON.stringify(before), after && JSON.stringify(after), Date.now(),
    ],
  })
  return receipt
}

export async function undoneActions(userId: string, conversationId: string): Promise<Set<string>> {
  await ensureSchema()
  const result = await db.execute({
    sql: `SELECT id FROM agent_actions WHERE user_id = ? AND conversation_id = ? AND undone = 1`,
    args: [userId, conversationId],
  })
  return new Set(result.rows.map((r) => String(r.id)))
}

export type UndoResult = { ok: true } | { ok: false; error: string }

/** Puts a row back as it was. Refuses when that would lose anything added since. */
export async function undoAction(userId: string, actionId: string): Promise<UndoResult> {
  await ensureSchema()
  const found = await db.execute({ sql: `SELECT * FROM agent_actions WHERE id = ? AND user_id = ?`, args: [actionId, userId] })
  const action = found.rows[0]
  if (!action) return { ok: false, error: "That change wasn't found." }
  if (action.undone) return { ok: true }

  const target = JSON.parse(String(action.target)) as Target
  const before = action.before_row ? (JSON.parse(String(action.before_row)) as Row) : null
  const after = action.after_row ? (JSON.parse(String(action.after_row)) as Row) : null
  if (!same(await snapshot(userId, target), after)) {
    return {
      ok: false,
      error:
        target.table === "ray_i_requests"
          ? "Ray-I has already started this. Stop it in T3."
          : "This changed again afterwards. Undo the newer change first, or edit it by hand.",
    }
  }

  const { sql, args } = where(userId, target)
  if (!before) {
    for (const [table, column] of CHILDREN[target.table]) {
      const child = await db.execute({ sql: `SELECT 1 FROM ${table} WHERE ${column} = ? LIMIT 1`, args: [target.key.id] })
      if (child.rows.length) return { ok: false, error: "Something was added to this. Undo or remove that first." }
    }
  }
  const columns = Object.keys(before ?? {})
  const restore = !before
    ? { sql: `DELETE FROM ${target.table} WHERE ${sql}`, args }
    : after
      ? {
          sql: `UPDATE ${target.table} SET ${columns.map((c) => `${c} = ?`).join(", ")} WHERE ${sql}`,
          args: [...columns.map((c) => before[c]), ...args],
        }
      : {
          sql: `INSERT INTO ${target.table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
          args: columns.map((c) => before[c]),
        }
  await db.batch([restore, { sql: `UPDATE agent_actions SET undone = 1 WHERE id = ?`, args: [actionId] }])
  if (!before && after && (target.table === "photos" || target.table === "files")) await removePhotoFiles([String(after.url)])
  return { ok: true }
}
