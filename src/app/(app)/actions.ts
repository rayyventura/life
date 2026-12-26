"use server"

import { revalidatePath } from "next/cache"
import { auth } from "@/auth"
import { addDays, isValidDate, today } from "@/lib/dates"
import {
  LEARNING_KINDS, LEARNING_STATUSES, createAchievement, createLearningItem, deleteAchievement, deleteLearningItem,
  updateLearningItem, type LearningKind, type LearningStatus,
} from "@/lib/growth"
import { archiveHabit, createHabit, setHabitDone } from "@/lib/habits"
import { revokeConnection } from "@/lib/oauth"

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

export async function addHabit(form: FormData) {
  const userId = await requireUserId()
  const name = field(form, "name", 100)
  const times = Number(field(form, "times_per_week"))
  if (!name || !Number.isInteger(times) || times < 1 || times > 7) return
  await createHabit(userId, name, times)
  revalidatePath("/habits")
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

export async function addLearning(form: FormData) {
  const userId = await requireUserId()
  const title = field(form, "title")
  const kind = field(form, "kind") as LearningKind
  if (!title || !LEARNING_KINDS.includes(kind)) return
  await createLearningItem(userId, { title, kind, status: "planned", notes: field(form, "notes", 10_000) || undefined }, today())
  revalidatePath("/learning")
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

export async function addAchievement(form: FormData) {
  const userId = await requireUserId()
  const title = field(form, "title")
  const date = field(form, "date")
  if (!title || !isValidDate(date)) return
  await createAchievement(userId, {
    title, date,
    story: field(form, "story", 10_000) || undefined,
    impact: field(form, "impact", 5000) || undefined,
    skills: field(form, "skills") || undefined,
  })
  revalidatePath("/achievements")
}

export async function removeAchievement(form: FormData) {
  await deleteAchievement(await requireUserId(), field(form, "id"))
  revalidatePath("/achievements")
}

export async function disconnectApp(form: FormData) {
  await revokeConnection(await requireUserId(), field(form, "id"))
  revalidatePath("/settings")
}
