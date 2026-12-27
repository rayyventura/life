"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { auth } from "@/auth"
import { addDays, isValidDate, today } from "@/lib/dates"
import { deleteFile } from "@/lib/files"
import { LEARNING_STATUSES, deleteAchievement, deleteLearningItem, updateLearningItem, type LearningStatus } from "@/lib/growth"
import { archiveHabit, setHabitDone } from "@/lib/habits"
import { TOOLS, ToolError } from "@/lib/mcp/tools"
import { revokeConnection } from "@/lib/oauth"
import { deletePage } from "@/lib/pages"

// Actions can be called directly, so each one checks who is asking and what was sent.
async function requireUserId(): Promise<string> {
  const session = await auth()
  if (!session?.user?.id) throw new Error("Unauthorized")
  return session.user.id
}

function field(form: FormData, name: string, max = 500): string {
  const value = form.get(name)
  return typeof value === "string" ? value.trim().slice(0, max) : ""
}

const MANUAL_TOOLS = [
  "create_goal", "add_milestone", "create_habit", "add_learning", "add_achievement", "add_relationship_note", "write_page",
]

/** Saves a form through the same tool the chat uses. Returns what is wrong with it, or null once saved. */
export async function saveManually(toolName: string, form: FormData): Promise<string | null> {
  const userId = await requireUserId()
  const tool = MANUAL_TOOLS.includes(toolName) && TOOLS.find((t) => t.name === toolName)
  if (!tool) return "That can't be saved here."

  const args: Record<string, unknown> = {}
  form.forEach((value, key) => {
    if (typeof value === "string" && value.trim() && !key.startsWith("$")) args[key] = value
  })
  for (const key of ["times_per_week", "version"]) if (args[key]) args[key] = Number(args[key])
  if (toolName === "write_page" && !args.path) {
    const name = field(form, "title").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      .replace(/[^a-z0-9]+/g, "-").slice(0, 60).replace(/^-|-$/g, "")
    if (!name) return "Use some letters or numbers in the title."
    args.path = `${args.section}/${name}`
    delete args.section
  }

  try {
    await tool.run(userId, args)
  } catch (err) {
    if (!(err instanceof ToolError)) throw err
    if (err.message.startsWith("This page exists")) {
      return args.version
        ? "This page changed after you opened it. Copy your text, reload, then edit it again."
        : "A page with this title already exists. Open it from Knowledge to edit it."
    }
    return err.message
  }
  revalidatePath("/", "layout")
  return null
}

export async function removePage(form: FormData) {
  await deletePage(await requireUserId(), field(form, "path"))
  revalidatePath("/knowledge")
  redirect("/knowledge")
}

export async function toggleHabit(form: FormData) {
  const userId = await requireUserId()
  const date = field(form, "date")
  // One day of slack, for when the person's day has started before the server's.
  if (!isValidDate(date) || date > addDays(today(), 1)) return
  await setHabitDone(userId, field(form, "id"), date, field(form, "done") === "true")
  revalidatePath("/habits")
}

export async function removeHabit(form: FormData) {
  await archiveHabit(await requireUserId(), field(form, "id"))
  revalidatePath("/habits")
}

export async function moveLearning(form: FormData) {
  const userId = await requireUserId()
  const status = field(form, "status") as LearningStatus
  if (!LEARNING_STATUSES.includes(status)) return
  await updateLearningItem(userId, field(form, "id"), { status }, today())
  revalidatePath("/learning")
}

export async function removeLearning(form: FormData) {
  await deleteLearningItem(await requireUserId(), field(form, "id"))
  revalidatePath("/learning")
}

export async function removeAchievement(form: FormData) {
  await deleteAchievement(await requireUserId(), field(form, "id"))
  revalidatePath("/achievements")
}

export async function removeDocument(form: FormData) {
  await deleteFile(await requireUserId(), field(form, "id"))
  revalidatePath("/gallery")
}

export async function disconnectApp(form: FormData) {
  await revokeConnection(await requireUserId(), field(form, "id"))
  revalidatePath("/settings")
}
