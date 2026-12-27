import {
  createGoal, createMilestone, createRelationshipEntry, getGoal, getGoals, getJournalEntries, getJournalEntryByDate,
  getMilestones, getRelationshipEntries, search, updateGoal, updateMilestone, upsertJournalEntry,
} from "@/lib/db"
import { isValidDate, today } from "@/lib/dates"
import {
  LEARNING_KINDS, LEARNING_STATUSES, createAchievement, createLearningItem, getAchievements, getLearningItems, updateLearningItem,
} from "@/lib/growth"
import { createHabit, getHabits, setHabitDone } from "@/lib/habits"
import { MAX_PAGE_LENGTH, PAGE_SECTIONS, getPage, isPagePath, listPages, searchPages, writePage } from "@/lib/pages"
import { createRayIRequest, finishRayIRequest, listRayIRequests } from "@/lib/ray-i"
import { GOAL_CATEGORIES, GOAL_STATUSES, parseTags, stringifyTags } from "@/lib/utils"

/** A problem the model should read and fix, such as a missing field. */
export class ToolError extends Error {}

type Args = Record<string, unknown>
type Props = Record<string, unknown>

export interface Tool {
  name: string
  title: string
  description: string
  inputSchema: { type: "object"; properties: Props; required?: string[]; additionalProperties: false }
  readOnly: boolean
  run: (userId: string, args: Args) => Promise<unknown>
}

const MOODS = ["amazing", "good", "okay", "low", "rough"] as const
const SENTIMENTS = ["positive", "neutral", "difficult"] as const

const text = (description: string) => ({ type: "string", description })
const oneOf = (values: readonly string[], description?: string) => ({ type: "string", enum: values, ...(description && { description }) })
const DATE = text("YYYY-MM-DD. Defaults to today.")

function schema(properties: Props = {}, required?: string[]): Tool["inputSchema"] {
  return { type: "object", properties, ...(required && { required }), additionalProperties: false }
}

function str(args: Args, key: string, max = 500): string | undefined {
  const v = args[key]
  if (v === undefined || v === null) return undefined
  if (typeof v !== "string") throw new ToolError(`${key} must be text`)
  if (v.length > max) throw new ToolError(`${key} is too long: the most is ${max} characters`)
  return v.trim() || undefined
}

function need(args: Args, key: string, max?: number): string {
  const v = str(args, key, max)
  if (!v) throw new ToolError(`${key} is required`)
  return v
}

function choice<T extends string>(args: Args, key: string, values: readonly T[]): T | undefined {
  const v = str(args, key)
  if (v === undefined) return undefined
  if (!values.includes(v as T)) throw new ToolError(`${key} must be one of: ${values.join(", ")}`)
  return v as T
}

function date(args: Args, key = "date"): string | undefined {
  const v = str(args, key)
  if (v && !isValidDate(v)) throw new ToolError(`${key} must be a real date like ${today()}`)
  return v
}

function int(args: Args, key: string, min: number, max: number, fallback: number): number {
  const v = args[key] ?? fallback
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) {
    throw new ToolError(`${key} must be a whole number from ${min} to ${max}`)
  }
  return v
}

function bool(args: Args, key: string, fallback: boolean): boolean {
  const v = args[key] ?? fallback
  if (typeof v !== "boolean") throw new ToolError(`${key} must be true or false`)
  return v
}

function pagePath(args: Args): string {
  const path = need(args, "path", 100)
  if (!isPagePath(path)) {
    throw new ToolError(`path must be a section and a short lowercase name, like people/ana. Sections: ${PAGE_SECTIONS.join(", ")}`)
  }
  return path
}

async function goalViews(userId: string, status?: string) {
  const goals = (await getGoals(userId)).filter((g) => !status || g.status === status)
  return Promise.all(
    goals.map(async (g) => ({
      id: g.id, title: g.title, description: g.description, category: g.category, status: g.status, target_date: g.target_date,
      milestones: (await getMilestones(userId, g.id)).map((m) => ({ id: m.id, title: m.title, done: !!m.done })),
    }))
  )
}

const habitViews = async (userId: string) =>
  (await getHabits(userId, today())).map((h) => ({
    id: h.id, name: h.name, times_per_week: h.times_per_week, streak: h.streak, recent_dates: h.dates.slice(-14),
  }))

export const TOOLS: Tool[] = [
  {
    name: "get_overview",
    title: "Overview",
    description: "Start here. Returns today's date, active goals with milestones, habits with streaks, and what is being learned now.",
    inputSchema: schema(),
    readOnly: true,
    async run(userId) {
      const [goals, habits, learning] = await Promise.all([goalViews(userId, "active"), habitViews(userId), getLearningItems(userId)])
      return { today: today(), goals, habits, learning_now: learning.filter((l) => l.status === "in_progress") }
    },
  },
  {
    name: "search",
    title: "Search",
    description: "Finds journal entries, goals and knowledge pages containing the given words.",
    inputSchema: schema({ query: text("Words to look for") }, ["query"]),
    readOnly: true,
    async run(userId, args) {
      const query = need(args, "query")
      const [found, pages] = await Promise.all([search(userId, query), searchPages(userId, query)])
      return { ...found, pages }
    },
  },
  {
    name: "list_goals",
    title: "List goals",
    description: "Lists goals with their milestones.",
    inputSchema: schema({ status: oneOf(GOAL_STATUSES, "Leave out for all") }),
    readOnly: true,
    run: async (userId, args) => ({ goals: await goalViews(userId, choice(args, "status", GOAL_STATUSES)) }),
  },
  {
    name: "create_goal",
    title: "Create goal",
    description: "Adds a goal.",
    inputSchema: schema(
      { title: text("The goal"), category: oneOf(GOAL_CATEGORIES), description: text("Why it matters"), target_date: text("YYYY-MM-DD") },
      ["title", "category"]
    ),
    readOnly: false,
    async run(userId, args) {
      const category = choice(args, "category", GOAL_CATEGORIES)
      if (!category) throw new ToolError("category is required")
      const goal = await createGoal(userId, {
        title: need(args, "title"), category, description: str(args, "description", 5000), target_date: date(args, "target_date"),
      })
      return { id: goal.id, title: goal.title }
    },
  },
  {
    name: "update_goal",
    title: "Update goal",
    description: "Changes the given fields of a goal. Get its id from list_goals.",
    inputSchema: schema(
      { goal_id: text("Goal id"), title: text("New title"), description: text("New description"), status: oneOf(GOAL_STATUSES), target_date: text("YYYY-MM-DD") },
      ["goal_id"]
    ),
    readOnly: false,
    async run(userId, args) {
      const id = need(args, "goal_id")
      if (!(await getGoal(userId, id))) throw new ToolError("No goal has that id. Call list_goals.")
      await updateGoal(userId, id, {
        title: str(args, "title"), description: str(args, "description", 5000),
        status: choice(args, "status", GOAL_STATUSES), target_date: date(args, "target_date"),
      })
      return { id, updated: true }
    },
  },
  {
    name: "add_milestone",
    title: "Add milestone",
    description: "Adds a step to a goal.",
    inputSchema: schema({ goal_id: text("Goal id"), title: text("The step") }, ["goal_id", "title"]),
    readOnly: false,
    async run(userId, args) {
      const goalId = need(args, "goal_id")
      const order = (await getMilestones(userId, goalId)).length
      const milestone = await createMilestone(goalId, userId, { title: need(args, "title"), order_idx: order })
      if (!milestone) throw new ToolError("No goal has that id. Call list_goals.")
      return { id: milestone.id, title: milestone.title }
    },
  },
  {
    name: "set_milestone_done",
    title: "Tick milestone",
    description: "Marks a milestone done, or not done.",
    inputSchema: schema({ milestone_id: text("Milestone id"), done: { type: "boolean", description: "Default true" } }, ["milestone_id"]),
    readOnly: false,
    async run(userId, args) {
      const id = need(args, "milestone_id")
      const done = bool(args, "done", true)
      if (!(await updateMilestone(id, userId, { done }))) throw new ToolError("No milestone has that id. Call list_goals.")
      return { id, done }
    },
  },
  {
    name: "list_journal",
    title: "Read journal",
    description: "Returns journal entries, newest first.",
    inputSchema: schema({ limit: { type: "integer", minimum: 1, maximum: 50, description: "Default 10" }, date: text("Only this day, YYYY-MM-DD") }),
    readOnly: true,
    async run(userId, args) {
      const day = date(args)
      const one = day ? await getJournalEntryByDate(userId, day) : null
      const entries = day ? (one ? [one] : []) : await getJournalEntries(userId, { limit: int(args, "limit", 1, 50, 10) })
      return { entries: entries.map((e) => ({ date: e.date, title: e.title, body: e.body, mood: e.mood, tags: parseTags(e.tags) })) }
    },
  },
  {
    name: "write_journal",
    title: "Write journal",
    description: "Writes to a day's journal entry. Text is added after what is already there, never over it.",
    inputSchema: schema(
      { body: text("What to write, in the user's voice"), date: DATE, title: text("Short title made from what the entry says, never the date. Needed when the day has none."), replace_title: { type: "boolean", description: "Use title even if the day has one. Default false" }, mood: oneOf(MOODS), tags: { type: "array", items: { type: "string" } } },
      ["body"]
    ),
    readOnly: false,
    async run(userId, args) {
      const day = date(args) ?? today()
      const body = need(args, "body", 20_000)
      const title = str(args, "title")
      const mood = choice(args, "mood", MOODS)
      const tags = args.tags ?? []
      if (!Array.isArray(tags) || tags.length > 20 || !tags.every((t) => typeof t === "string" && t.length <= 50)) {
        throw new ToolError("tags must be a list of at most 20 short words")
      }
      const existing = await getJournalEntryByDate(userId, day)
      if (!existing?.title && !title) throw new ToolError("title is required: this day has none yet")
      const allTags = Array.from(new Set([...parseTags(existing?.tags ?? null), ...tags]))
      await upsertJournalEntry(userId, day, {
        title: existing?.title && !bool(args, "replace_title", false) ? undefined : title,
        body: existing?.body ? `${existing.body}\n\n${body}` : body,
        mood,
        tags: allTags.length ? stringifyTags(allTags) : undefined,
      })
      return { date: day, added_to_existing: !!existing }
    },
  },
  {
    name: "list_relationship_notes",
    title: "Read relationship notes",
    description: "Returns notes about people, newest first.",
    inputSchema: schema({ person: text("Only this person") }),
    readOnly: true,
    async run(userId, args) {
      const person = str(args, "person")?.toLowerCase()
      const notes = await getRelationshipEntries(userId, person ? 500 : 50)
      return {
        notes: notes
          .filter((n) => !person || n.person.toLowerCase().includes(person))
          .map((n) => ({ date: n.date, person: n.person, note: n.note, sentiment: n.sentiment })),
      }
    },
  },
  {
    name: "add_relationship_note",
    title: "Add relationship note",
    description: "Saves a note about time with someone or how things are going with them.",
    inputSchema: schema({ person: text("Who"), note: text("What happened"), sentiment: oneOf(SENTIMENTS), date: DATE }, ["person", "note"]),
    readOnly: false,
    async run(userId, args) {
      const entry = await createRelationshipEntry(userId, {
        person: need(args, "person", 100), note: need(args, "note", 5000),
        sentiment: choice(args, "sentiment", SENTIMENTS), date: date(args) ?? today(), source: "mcp",
      })
      return { id: entry.id, person: entry.person, date: entry.date }
    },
  },
  {
    name: "list_habits",
    title: "List habits",
    description: "Lists habits with their current streaks.",
    inputSchema: schema(),
    readOnly: true,
    run: async (userId) => ({ today: today(), habits: await habitViews(userId) }),
  },
  {
    name: "create_habit",
    title: "Create habit",
    description: "Starts tracking a habit.",
    inputSchema: schema({ name: text("The habit"), times_per_week: { type: "integer", minimum: 1, maximum: 7, description: "7 is daily, the default" } }, ["name"]),
    readOnly: false,
    async run(userId, args) {
      const name = need(args, "name", 100)
      return { id: await createHabit(userId, name, int(args, "times_per_week", 1, 7, 7)), name }
    },
  },
  {
    name: "log_habit",
    title: "Log habit",
    description: "Marks a habit done on a day, or not done to undo it.",
    inputSchema: schema({ habit_id: text("Habit id"), date: DATE, done: { type: "boolean", description: "Default true" } }, ["habit_id"]),
    readOnly: false,
    async run(userId, args) {
      const day = date(args) ?? today()
      if (day > today()) throw new ToolError("date can't be in the future")
      const id = need(args, "habit_id")
      if (!(await setHabitDone(userId, id, day, bool(args, "done", true)))) throw new ToolError("No habit has that id. Call list_habits.")
      const habit = (await habitViews(userId)).find((h) => h.id === id)
      return { habit_id: id, name: habit?.name, date: day, streak: habit?.streak }
    },
  },
  {
    name: "list_learning",
    title: "List learning",
    description: "Lists books, courses, topics and articles.",
    inputSchema: schema({ status: oneOf(LEARNING_STATUSES, "Leave out for all") }),
    readOnly: true,
    async run(userId, args) {
      const status = choice(args, "status", LEARNING_STATUSES)
      return { items: (await getLearningItems(userId)).filter((l) => !status || l.status === status) }
    },
  },
  {
    name: "add_learning",
    title: "Add learning",
    description: "Adds a book, course, topic or article.",
    inputSchema: schema(
      { title: text("Its name"), kind: oneOf(LEARNING_KINDS, "Default topic"), status: oneOf(LEARNING_STATUSES, "Default planned"), notes: text("Notes") },
      ["title"]
    ),
    readOnly: false,
    async run(userId, args) {
      const title = need(args, "title")
      const id = await createLearningItem(
        userId,
        {
          title, kind: choice(args, "kind", LEARNING_KINDS) ?? "topic",
          status: choice(args, "status", LEARNING_STATUSES) ?? "planned", notes: str(args, "notes", 10_000),
        },
        today()
      )
      return { id, title }
    },
  },
  {
    name: "update_learning",
    title: "Update learning",
    description: "Changes the status or notes of a learning item. New notes replace the old ones.",
    inputSchema: schema({ item_id: text("Item id"), status: oneOf(LEARNING_STATUSES), notes: text("Full new notes") }, ["item_id"]),
    readOnly: false,
    async run(userId, args) {
      const id = need(args, "item_id")
      const data = { status: choice(args, "status", LEARNING_STATUSES), notes: str(args, "notes", 10_000) }
      if (!(await updateLearningItem(userId, id, data, today()))) throw new ToolError("No item has that id. Call list_learning.")
      return { id, updated: true }
    },
  },
  {
    name: "list_achievements",
    title: "List achievements",
    description: "Lists achievements, newest first.",
    inputSchema: schema(),
    readOnly: true,
    run: async (userId) => ({ achievements: await getAchievements(userId) }),
  },
  {
    name: "add_achievement",
    title: "Add achievement",
    description: "Records something the user achieved, while the details are fresh.",
    inputSchema: schema(
      { title: text("What was achieved"), story: text("The situation and what the user did"), impact: text("What changed, with numbers if known"), skills: text("Skills shown"), date: DATE },
      ["title"]
    ),
    readOnly: false,
    async run(userId, args) {
      const title = need(args, "title")
      const id = await createAchievement(userId, {
        title, date: date(args) ?? today(), story: str(args, "story", 10_000), impact: str(args, "impact", 5000), skills: str(args, "skills"),
      })
      return { id, title }
    },
  },
  {
    name: "list_pages",
    title: "Knowledge index",
    description: "The index of knowledge pages: what is known about the user, by topic. Read it before answering questions about them.",
    inputSchema: schema(),
    readOnly: true,
    run: async (userId) => ({ sections: PAGE_SECTIONS, pages: await listPages(userId) }),
  },
  {
    name: "read_page",
    title: "Read page",
    description: "Returns a knowledge page and its version, which write_page needs.",
    inputSchema: schema({ path: text("From the index, like people/ana") }, ["path"]),
    readOnly: true,
    async run(userId, args) {
      const page = await getPage(userId, pagePath(args))
      if (!page) throw new ToolError("No page has that path. Call list_pages.")
      const { id: _, ...view } = page
      return view
    },
  },
  {
    name: "write_page",
    title: "Write page",
    description:
      "Creates a knowledge page, or replaces one. To change a page, read it first, then send the whole page as it should now read, with its version. Keep what is still true.",
    inputSchema: schema(
      {
        path: text(`Section and short name, like people/ana. Sections: ${PAGE_SECTIONS.join(", ")}`),
        title: text("Title"),
        description: text("One sentence saying what the page covers, for the index"),
        body: text("The page: ## headings, - lists and [[section/name]] links to other pages"),
        version: { type: "integer", minimum: 1, description: "From read_page. Leave out for a new page." },
      },
      ["path", "title", "description", "body"]
    ),
    readOnly: false,
    async run(userId, args) {
      const path = pagePath(args)
      const version = args.version === undefined || args.version === null ? undefined : int(args, "version", 1, 1_000_000, 1)
      const page = {
        path, version, title: need(args, "title", 200), description: need(args, "description", 300), body: need(args, "body", MAX_PAGE_LENGTH),
      }
      if (!(await writePage(userId, page, today()))) {
        throw new ToolError("This page exists in another version, or the version you gave has no page. Call read_page, then send the whole page again.")
      }
      return { path, title: page.title }
    },
  },
  {
    name: "list_ray_i_requests",
    title: "List Ray-I jobs",
    description: "Lists jobs sent from life to Ray-I, the user's engineering assistant, newest first, with their results.",
    inputSchema: schema(),
    readOnly: true,
    run: async (userId) => ({ requests: await listRayIRequests(userId) }),
  },
  {
    name: "finish_ray_i_request",
    title: "Finish Ray-I job",
    description: "For Ray-I only: marks a job from life done and shows the user its result.",
    inputSchema: schema({ request_id: text("Request id"), result: text("The outcome in a few plain sentences, with any PR link") }, ["request_id", "result"]),
    readOnly: false,
    async run(userId, args) {
      const id = need(args, "request_id")
      if (!(await finishRayIRequest(userId, id, need(args, "result", 5000)))) throw new ToolError("No started request has that id.")
      return { id, done: true }
    },
  },
]

/** Only for the chat inside life. Over MCP, Ray-I could otherwise send jobs to itself. */
export const ASK_RAY_I: Tool = {
  name: "ask_ray_i",
  title: "Ask Ray-I",
  description:
    "Sends a job to Ray-I, the user's engineering assistant on their Mac, for work that needs code, files or research. Use it only when the user asks for such work to be done.",
  inputSchema: schema({ request: text("The whole job, clear without this conversation. Leave out private details it doesn't need.") }, ["request"]),
  readOnly: false,
  run: async (userId, args) => ({ id: await createRayIRequest(userId, need(args, "request", 10_000)) }),
}
