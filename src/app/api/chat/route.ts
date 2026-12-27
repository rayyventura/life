import Groq from "groq-sdk"
import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { runAgent, type ChatMessage, type Complete } from "@/lib/agent"
import { getChatSession, saveChatSession } from "@/lib/db"
import { canAskRayI } from "@/lib/ray-i"
import { undoneActions } from "@/lib/undo"
import { generateId } from "@/lib/utils"

export const dynamic = "force-dynamic"
export const maxDuration = 60

const MAX_MESSAGE_LENGTH = 20_000

const MAX_WAIT_MS = 10_000

const isRateLimit = (err: unknown) => err instanceof Groq.APIError && err.status === 429

/** How long to wait before a second try, or null when one wouldn't help. */
function retryDelay(err: unknown): number | null {
  if (!(err instanceof Groq.APIError)) return null
  // Groq answers 400 when the model wrote a broken tool call. A second try usually works.
  if (err.status === 400) return 0
  const wait = Number(err.headers?.["retry-after"]) * 1000
  return isRateLimit(err) && wait > 0 && wait <= MAX_WAIT_MS ? wait : null
}

function groqComplete(): Complete {
  const groq = new Groq({ apiKey: process.env.GROQ_API_KEY, timeout: 15_000, maxRetries: 0 })
  const ask: Complete = async (messages, tools) => {
    const request = {
      model: "openai/gpt-oss-120b",
      messages,
      tools,
      temperature: 0.3,
      // Includes the model's own reasoning. Groq's limits are per minute, so both are kept small.
      max_tokens: 3000,
      reasoning_effort: "low",
    }
    const completion = await groq.chat.completions.create(request)
    const { content, tool_calls } = completion.choices[0].message
    return { content, tool_calls }
  }
  return async (messages, tools) => {
    try {
      return await ask(messages, tools)
    } catch (err) {
      const delay = retryDelay(err)
      if (delay === null) throw err
      await new Promise((done) => setTimeout(done, delay))
      return ask(messages, tools)
    }
  }
}

/** Brings a conversation back after the page was left or reloaded. */
export async function GET(req: Request) {
  const session = await auth()
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const id = new URL(req.url).searchParams.get("id") ?? ""
  const saved = await getChatSession(session.user.id, id)
  if (!saved) return NextResponse.json({ messages: [] })
  const undone = await undoneActions(session.user.id, id)
  const messages = (JSON.parse(saved.messages) as ChatMessage[]).map((m) => ({
    ...m,
    actions: m.actions?.map((a) => ({ ...a, undone: undone.has(a.id) })),
  }))
  return NextResponse.json({ messages })
}

export async function POST(req: Request) {
  const session = await auth()
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const userId = session.user.id

  const body = (await req.json().catch(() => null)) as { conversationId?: unknown; text?: unknown } | null
  const text = typeof body?.text === "string" ? body.text.trim() : ""
  if (!text || text.length > MAX_MESSAGE_LENGTH) {
    return NextResponse.json({ error: `Send between 1 and ${MAX_MESSAGE_LENGTH} characters.` }, { status: 400 })
  }

  // The browser picks the id, so a message sent again after a lost reply still finds what was saved the first time.
  const id = body?.conversationId
  const conversationId = typeof id === "string" && /^[0-9a-f-]{36}$/.test(id) ? id : generateId()
  const earlier = await getChatSession(userId, conversationId)
  const history = earlier ? (JSON.parse(earlier.messages) as ChatMessage[]) : []

  let answer: Awaited<ReturnType<typeof runAgent>>
  try {
    answer = await runAgent({
      userId, conversationId, history, text,
      undone: await undoneActions(userId, conversationId),
      canAskRayI: canAskRayI(session.user.email),
      complete: groqComplete(),
    })
  } catch (err) {
    console.error("Chat failed:", err)
    if (isRateLimit(err)) {
      return NextResponse.json({ error: "The AI has reached its usage limit for now. Wait a minute, then send again." }, { status: 429 })
    }
    return NextResponse.json({ error: "AI service unavailable" }, { status: 502 })
  }

  const messages: ChatMessage[] = [
    ...history,
    { role: "user", content: text },
    { role: "assistant", content: answer.reply, actions: answer.actions },
  ]
  const saveFailed = await saveChatSession(userId, conversationId, messages).then(
    () => false,
    (err) => {
      console.error("Failed to save conversation:", err)
      return true
    }
  )
  return NextResponse.json({ ...answer, saveFailed })
}
