"use client"

import { useState, useRef, useEffect } from "react"
import { useRouter } from "next/navigation"
import {
  startDictation,
  VOICE_UNSUPPORTED,
  type Dictation,
  type DictationState,
  type Recognizer,
} from "@/lib/dictation"
import type { Receipt } from "@/lib/undo"
import { LIFE_CHANGED } from "@/lib/utils"
import styles from "./AIChat.module.css"

interface Message {
  role: "user" | "assistant"
  content: string
  actions?: Array<Receipt & { undone?: boolean }>
  saveFailed?: boolean
}

declare global {
  interface Window {
    SpeechRecognition?: new () => Recognizer
    webkitSpeechRecognition?: new () => Recognizer
  }
}

/** Remembers the open conversation in this tab, so following a link doesn't lose it. */
const CONVERSATION_KEY = "life:conversation"

const SUBTITLES: Record<DictationState, string> = {
  idle: "Tell me what you did, what you want, or how you feel. I'll file it where it belongs.",
  starting: "Allow the microphone if your browser asks…",
  listening: "Listening… Pause as long as you like. Press send when you're done, or stop to check your words first.",
  stopping: "Finishing your last words…",
}

export default function AIChat({ userName }: { userName: string }) {
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState("")
  const [voice, setVoice] = useState<DictationState>("idle")
  const [isLoading, setIsLoading] = useState(false)
  const [notice, setNotice] = useState<{ text: string; isError: boolean } | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [undoing, setUndoing] = useState<string | null>(null)

  const router = useRouter()
  const conversationId = useRef<string | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const dictationRef = useRef<Dictation | null>(null)
  const isListening = voice === "listening"
  const voiceActive = voice !== "idle"

  useEffect(() => () => dictationRef.current?.cancel(), [])

  useEffect(() => {
    const id = sessionStorage.getItem(CONVERSATION_KEY)
    if (!id) return
    fetch(`/api/chat?id=${encodeURIComponent(id)}`)
      .then((r) => r.json())
      .then((data: { messages?: Message[] }) => {
        // Leave it if a new conversation was started while this one was loading.
        if (!data.messages?.length || conversationId.current) return
        conversationId.current = id
        setMessages(data.messages)
        setExpanded(true)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })
  }, [messages, isLoading])

  const showChanges = () => {
    window.dispatchEvent(new Event(LIFE_CHANGED))
    router.refresh()
  }

  const undo = async (id: string) => {
    setUndoing(id)
    setNotice(null)
    try {
      const res = await fetch(`/api/actions/${id}/undo`, { method: "POST" })
      const data = await res.json()
      if (!res.ok) return setNotice({ text: data.error, isError: true })
      setMessages((all) => all.map((m) => ({ ...m, actions: m.actions?.map((a) => (a.id === id ? { ...a, undone: true } : a)) })))
      showChanges()
    } catch {
      setNotice({ text: "That couldn't be undone. Check your connection and try again.", isError: true })
    } finally {
      setUndoing(null)
    }
  }

  const send = async () => {
    const text = input.trim()
    if (!text || isLoading) return
    dictationRef.current?.cancel()
    const next: Message[] = [...messages, { role: "user", content: text }]
    setMessages(next)
    setInput("")
    setNotice(null)
    setIsLoading(true)
    setExpanded(true)
    conversationId.current ??= crypto.randomUUID()
    sessionStorage.setItem(CONVERSATION_KEY, conversationId.current)

    let problem = "Your message didn't get a reply, so it's back in the box. Try again, or reload the page if you may have been signed out."
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: conversationId.current, text }),
      })
      const data = res.redirected ? null : await res.json()
      if (res.status === 429) problem = `${data.error} Your message is back in the box.`
      if (!data?.reply) throw new Error("No reply")
      setMessages([
        ...next,
        { role: "assistant", content: data.reply, actions: data.actions, saveFailed: data.saveFailed },
      ])
      if (data.actions.length) showChanges()
    } catch {
      // Put the words back so nothing the user said is lost.
      setMessages(messages)
      setInput(text)
      setNotice({
        text: problem,
        isError: true,
      })
    } finally {
      setIsLoading(false)
    }
  }

  const startVoice = () => {
    const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition
    if (!Recognition) {
      setNotice({ text: VOICE_UNSUPPORTED, isError: true })
      return
    }
    setNotice(null)
    dictationRef.current = startDictation({
      create: () => new Recognition(),
      lang: navigator.language || "en-US",
      initialText: input,
      continuous: !/Android/i.test(navigator.userAgent),
      onText: (text) => {
        setInput(text)
        setNotice(null)
      },
      onState: setVoice,
      onError: (text) => setNotice({ text, isError: true }),
      onHint: (text) => setNotice({ text, isError: false }),
    })
  }

  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      send()
    }
  }

  const hour = new Date().getHours()
  const timeGreeting = hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"
  const firstName = userName.split(" ")[0]

  return (
    <div className={`${styles.root} ${expanded ? styles.expanded : ""}`}>
      {/* Header */}
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          <span className={styles.pulse} data-listening={isListening} />
          <div>
            <h2 className={styles.title}>
              {messages.length === 0
                ? `How was your ${timeGreeting}, ${firstName}?`
                : "Continue the conversation"}
            </h2>
            <p className={styles.subtitle}>
              {SUBTITLES[voice]}
            </p>
          </div>
        </div>
        {messages.length > 0 && (
          <button
            className={styles.toggleBtn}
            onClick={() => setExpanded((e) => !e)}
          >
            {expanded ? "Collapse" : "Expand"}
          </button>
        )}
      </div>

      {/* Chat history */}
      {expanded && messages.length > 0 && (
        <div className={styles.messages}>
          {messages.map((msg, i) => (
            <div key={i} className={`${styles.msg} ${msg.role === "user" ? styles.userMsg : styles.aiMsg}`}>
              {msg.role === "assistant" && <span className={styles.aiIcon}>✦</span>}
              <div className={styles.msgContent}>
                <p className={styles.msgText}>{msg.content}</p>
                {msg.actions?.map((action) => (
                  <div key={action.id} className={styles.createdCard} data-undone={!!action.undone}>
                    <span className={styles.createdText}>
                      {action.label}:{" "}
                      {action.href && !action.undone ? <a href={action.href}>{action.text || "Open"}</a> : <em>{action.text}</em>}
                    </span>
                    {action.undone ? (
                      <span>Undone</span>
                    ) : (
                      <button
                        type="button"
                        className={styles.undoBtn}
                        onClick={() => undo(action.id)}
                        disabled={undoing !== null || isLoading}
                        aria-label={`Undo ${action.label}: ${action.text}`}
                      >
                        Undo
                      </button>
                    )}
                  </div>
                ))}
                {msg.saveFailed && (
                  <p className={`${styles.notice} ${styles.noticeError}`} role="alert">
                    This conversation couldn't be kept, so I won't remember it in the next message. Anything listed above is saved.
                  </p>
                )}
              </div>
            </div>
          ))}
          {isLoading && (
            <div className={`${styles.msg} ${styles.aiMsg}`}>
              <span className={styles.aiIcon}>✦</span>
              <div className={styles.thinking}>
                <span /><span /><span />
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      )}

      {/* Input area */}
      <div className={styles.inputArea}>
        {notice && (
          <p className={`${styles.notice} ${notice.isError ? styles.noticeError : ""}`} role={notice.isError ? "alert" : "status"}>
            {notice.text}
          </p>
        )}

        <div className={styles.inputRow}>
          <button
            type="button"
            className={`${styles.micBtn} ${voiceActive ? styles.micActive : ""}`}
            onClick={() => (voiceActive ? dictationRef.current?.stop() : startVoice())}
            title={voiceActive ? "Stop voice input" : "Start voice input"}
            aria-label={voiceActive ? "Stop voice input" : "Start voice input"}
            disabled={isLoading || voice === "stopping"}
          >
            {voiceActive ? (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                <rect x="6" y="6" width="12" height="12" rx="2" />
              </svg>
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <line x1="12" y1="19" x2="12" y2="23" />
                <line x1="8" y1="23" x2="16" y2="23" />
              </svg>
            )}
          </button>

          <textarea
            className={styles.textarea}
            placeholder={isListening ? "Listening…" : "What's on your mind?"}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKey}
            rows={2}
            disabled={isLoading}
            readOnly={voiceActive}
          />

          <button
            className={styles.sendBtn}
            aria-label="Send"
            onClick={send}
            disabled={!input.trim() || isLoading}
          >
            {isLoading ? <div className="spinner" style={{ width: 16, height: 16 }} /> : "→"}
          </button>
        </div>

        {messages.length > 0 && (
          <div className={styles.sessionActions}>
            <button
              className={styles.clearBtn}
              onClick={() => { conversationId.current = null; sessionStorage.removeItem(CONVERSATION_KEY); setMessages([]); setExpanded(false) }}
              disabled={isLoading}
            >
              Start new session
            </button>
            <a href="/insights" className={styles.insightsLink}>
              View all sessions →
            </a>
          </div>
        )}
      </div>
    </div>
  )
}
