export interface SpeechResultList {
  readonly length: number
  [index: number]: { readonly isFinal: boolean; [index: number]: { transcript: string } }
}

export interface Recognizer {
  continuous: boolean
  interimResults: boolean
  lang: string
  start(): void
  stop(): void
  abort(): void
  onstart: (() => void) | null
  onend: (() => void) | null
  onerror: ((event: { error: string }) => void) | null
  onresult: ((event: { results: SpeechResultList }) => void) | null
}

export type DictationState = "idle" | "starting" | "listening" | "stopping"

export interface DictationOptions {
  create: () => Recognizer
  lang: string
  /** Text already in the box. Speech is added after it. */
  initialText: string
  /** False on Android, where continuous mode repeats phrases. Listening restarts after each phrase instead. */
  continuous: boolean
  onText: (text: string) => void
  onState: (state: DictationState) => void
  onError: (message: string) => void
  /** Called when the browser says it is listening but no words arrive. */
  onHint: (message: string) => void
}

export interface Dictation {
  /** Finishes the last words, then ends. */
  stop(): void
  /** Ends at once and reports nothing more. */
  cancel(): void
}

export const VOICE_UNSUPPORTED = "Voice input doesn't work in this browser. Open life in Google Chrome, or type instead."

const HINT_AFTER_MS = 8000
const STOP_TIMEOUT_MS = 2000
const RESTART_DELAY_MS = 250
const MAX_SILENT_RUNS = 4

export function voiceErrorMessage(code: string): string {
  switch (code) {
    case "not-allowed":
      return "The microphone is blocked. Allow it for this site in your browser, and for the browser in your computer's privacy settings, then try again."
    case "audio-capture":
      return "No microphone was found. Connect one and try again."
    case "network":
      return "The browser couldn't reach its speech service. Check your connection, or open life in Google Chrome."
    case "service-not-allowed":
      return VOICE_UNSUPPORTED
    case "language-not-supported":
      return "The browser can't transcribe your browser's language. Change the browser language, or type instead."
    default:
      return "Voice input stopped unexpectedly. Your words so far are kept. Try again, or type instead."
  }
}

const joinWords = (...parts: string[]) => parts.map((p) => p.trim()).filter(Boolean).join(" ")

/**
 * Listens until told to stop. Browsers end recognition after a pause, so it starts again
 * by itself and keeps what was already said.
 */
export function startDictation(options: DictationOptions): Dictation {
  let committed = options.initialText
  let heard = ""
  let recognizer: Recognizer | null = null
  let stopping = false
  let done = false
  let silentRuns = 0
  let everHeard = false
  let hintTimer: ReturnType<typeof setTimeout> | undefined
  let stopTimer: ReturnType<typeof setTimeout> | undefined
  let restartTimer: ReturnType<typeof setTimeout> | undefined

  function finish(error?: string) {
    if (done) return
    done = true
    clearTimeout(hintTimer)
    clearTimeout(stopTimer)
    clearTimeout(restartTimer)
    const current = recognizer
    recognizer = null
    if (current) {
      current.onstart = current.onend = current.onerror = current.onresult = null
      try {
        current.abort()
      } catch {
        // It had already ended.
      }
    }
    options.onState("idle")
    if (error) options.onError(error)
  }

  function listen() {
    heard = ""
    try {
      const current = options.create()
      recognizer = current
      current.continuous = options.continuous
      current.interimResults = true
      current.lang = options.lang
      current.onstart = () => {
        if (stopping) return
        options.onState("listening")
        if (!everHeard) {
          hintTimer ??= setTimeout(
            () => options.onHint("Nothing heard yet. If you're speaking, check your microphone, or try Google Chrome."),
            HINT_AFTER_MS
          )
        }
      }
      current.onresult = ({ results }) => {
        heard = joinWords(...Array.from({ length: results.length }, (_, i) => results[i][0].transcript))
        if (!heard) return
        everHeard = true
        silentRuns = 0
        clearTimeout(hintTimer)
        options.onText(joinWords(committed, heard))
      }
      current.onerror = ({ error }) => {
        // Silence is normal: onend follows and listening starts again.
        if (error === "no-speech" || (error === "aborted" && stopping)) return
        finish(voiceErrorMessage(error))
      }
      current.onend = () => {
        recognizer = null
        if (heard) committed = joinWords(committed, heard)
        else silentRuns += 1
        if (stopping) return finish()
        if (silentRuns >= MAX_SILENT_RUNS) {
          return finish(
            everHeard ? undefined : "No speech was heard. Check your microphone, or open life in Google Chrome."
          )
        }
        restartTimer = setTimeout(listen, RESTART_DELAY_MS)
      }
      current.start()
    } catch {
      finish(voiceErrorMessage("start-failed"))
    }
  }

  options.onState("starting")
  listen()

  return {
    stop() {
      if (done || stopping) return
      stopping = true
      clearTimeout(hintTimer)
      clearTimeout(restartTimer)
      if (!recognizer) return finish()
      options.onState("stopping")
      stopTimer = setTimeout(() => finish(), STOP_TIMEOUT_MS)
      try {
        recognizer.stop()
      } catch {
        finish()
      }
    },
    cancel() {
      if (done) return
      options.onText = options.onError = options.onHint = () => {}
      finish()
    },
  }
}
