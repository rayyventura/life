import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { startDictation, voiceErrorMessage, type Recognizer } from "./dictation"

class FakeRecognizer implements Recognizer {
  static all: FakeRecognizer[] = []
  continuous = false
  interimResults = false
  lang = ""
  onstart: Recognizer["onstart"] = null
  onend: Recognizer["onend"] = null
  onerror: Recognizer["onerror"] = null
  onresult: Recognizer["onresult"] = null
  start = vi.fn(() => this.onstart?.())
  stop = vi.fn()
  abort = vi.fn()
  constructor() {
    FakeRecognizer.all.push(this)
  }
  say(...phrases: string[]) {
    this.onresult?.({ results: phrases.map((transcript) => ({ isFinal: true, 0: { transcript } })) })
  }
}

const latest = () => FakeRecognizer.all[FakeRecognizer.all.length - 1]

function begin(initialText = "") {
  const seen = { text: initialText, state: "", errors: [] as string[], hints: [] as string[] }
  const dictation = startDictation({
    create: () => new FakeRecognizer(),
    lang: "en-GB",
    initialText,
    continuous: true,
    onText: (t) => (seen.text = t),
    onState: (s) => (seen.state = s),
    onError: (m) => seen.errors.push(m),
    onHint: (m) => seen.hints.push(m),
  })
  return { seen, dictation }
}

beforeEach(() => {
  vi.useFakeTimers()
  FakeRecognizer.all = []
})
afterEach(() => vi.useRealTimers())

describe("dictation", () => {
  it("keeps listening, and keeps the words, when the browser ends after a pause", () => {
    const { seen } = begin("Typed first.")
    latest().say("I went for a run")
    latest().onend?.()
    vi.advanceTimersByTime(300)
    expect(FakeRecognizer.all).toHaveLength(2)
    latest().say("and then I", "read a book")
    expect(seen.text).toBe("Typed first. I went for a run and then I read a book")
    expect(seen.state).toBe("listening")
  })

  it("waits for the last words after stop", () => {
    const { seen, dictation } = begin()
    dictation.stop()
    expect(seen.state).toBe("stopping")
    latest().say("last words")
    latest().onend?.()
    expect(seen).toMatchObject({ text: "last words", state: "idle", errors: [] })
    vi.advanceTimersByTime(5000)
    expect(FakeRecognizer.all).toHaveLength(1)
  })

  it("ends when stopped between restarts, or when the browser never confirms", () => {
    const first = begin()
    latest().onend?.()
    first.dictation.stop()
    expect(first.seen.state).toBe("idle")

    const second = begin()
    second.dictation.stop()
    vi.advanceTimersByTime(2000)
    expect(second.seen.state).toBe("idle")
  })

  it("reports a failure once, keeps the words and does not restart", () => {
    const { seen } = begin()
    const recognizer = latest()
    recognizer.say("so far")
    recognizer.onerror?.({ error: "network" })
    recognizer.onend?.()
    vi.advanceTimersByTime(5000)
    expect(seen).toMatchObject({ text: "so far", state: "idle", errors: [voiceErrorMessage("network")] })
    expect(FakeRecognizer.all).toHaveLength(1)
  })

  it("hints, then gives up, when nothing is ever heard", () => {
    const { seen } = begin()
    vi.advanceTimersByTime(8000)
    expect(seen.hints).toHaveLength(1)
    for (let i = 0; i < 4; i++) {
      latest().onerror?.({ error: "no-speech" })
      latest().onend?.()
      vi.advanceTimersByTime(300)
    }
    expect(seen.state).toBe("idle")
    expect(seen.errors).toHaveLength(1)
    expect(FakeRecognizer.all).toHaveLength(4)
  })

  it("reports nothing after cancel", () => {
    const { seen, dictation } = begin()
    const recognizer = latest()
    dictation.cancel()
    recognizer.say("too late")
    expect(seen).toMatchObject({ text: "", state: "idle", errors: [] })
    expect(recognizer.abort).toHaveBeenCalled()
  })

  it("reports a browser that refuses to start", () => {
    const errors: string[] = []
    startDictation({
      create: () => {
        throw new Error("InvalidStateError")
      },
      lang: "en",
      initialText: "",
      continuous: true,
      onText: () => {},
      onState: () => {},
      onError: (m) => errors.push(m),
      onHint: () => {},
    })
    expect(errors).toHaveLength(1)
  })
})
