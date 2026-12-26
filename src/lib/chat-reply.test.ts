import { describe, expect, it } from "vitest"
import { parseAIReply } from "./chat-reply"

describe("parseAIReply", () => {
  it("throws when there is no reply, so a failure never looks like an answer", () => {
    for (const raw of [null, undefined, "", "{}", '{"reply":" "}', "not json"]) {
      expect(() => parseAIReply(raw)).toThrow()
    }
  })

  it("never saves a journal entry with missing text", () => {
    const parsed = parseAIReply('{"reply":"Hi","shouldSave":true,"journal":{"title":"A day"}}')
    expect(parsed.journal).toBeUndefined()
  })

  it("keeps complete entries and drops broken ones", () => {
    const parsed = parseAIReply(
      JSON.stringify({
        reply: "Nice",
        shouldSave: true,
        journal: { title: "A day", body: "I ran.", mood: "ecstatic", tags: ["run", 3] },
        goalUpdates: [{ category: "health", note: "Ran 5k" }, { category: "career" }],
        relationshipNotes: [{ person: "Sam", note: "Lunch", sentiment: "positive" }, null],
      })
    )
    expect(parsed.journal).toEqual({ title: "A day", body: "I ran.", mood: undefined, tags: ["run"] })
    expect(parsed.goalUpdates).toEqual([{ category: "health", note: "Ran 5k" }])
    expect(parsed.relationshipNotes).toEqual([{ person: "Sam", note: "Lunch", sentiment: "positive" }])
  })
})
