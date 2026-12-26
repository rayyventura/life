const MOODS = ["amazing", "good", "okay", "low", "rough"] as const
const SENTIMENTS = ["positive", "neutral", "difficult"] as const

export interface AIReply {
  reply: string
  shouldSave: boolean
  journal?: { title: string; body: string; mood?: (typeof MOODS)[number]; tags: string[] }
  goalUpdates: Array<{ category: string; note: string }>
  relationshipNotes: Array<{ person: string; note: string; sentiment?: (typeof SENTIMENTS)[number] }>
}

type Fields = Record<string, unknown>

const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "")
const list = (value: unknown) => (Array.isArray(value) ? value.filter(isFields) : [])

/** Reads the model's JSON. Throws when there is no reply, and leaves out any entry that is incomplete. */
export function parseAIReply(raw: string | null | undefined): AIReply {
  const data: unknown = JSON.parse(raw || "null")
  if (!isFields(data) || !text(data.reply)) throw new Error("The AI returned no reply")

  const journal = isFields(data.journal) ? data.journal : {}
  const [title, body] = [text(journal.title), text(journal.body)]
  return {
    reply: text(data.reply),
    shouldSave: data.shouldSave === true,
    journal:
      title && body
        ? {
            title,
            body,
            mood: MOODS.find((m) => m === journal.mood),
            tags: Array.isArray(journal.tags) ? journal.tags.map(text).filter(Boolean) : [],
          }
        : undefined,
    goalUpdates: list(data.goalUpdates)
      .map((g) => ({ category: text(g.category), note: text(g.note) }))
      .filter((g) => g.category && g.note),
    relationshipNotes: list(data.relationshipNotes)
      .map((r) => ({
        person: text(r.person),
        note: text(r.note),
        sentiment: SENTIMENTS.find((s) => s === r.sentiment),
      }))
      .filter((r) => r.person && r.note),
  }
}
