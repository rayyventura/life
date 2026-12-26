import { auth } from "@/auth"
import { NextResponse } from "next/server"
import { getGoal, updateGoal, deleteGoal } from "@/lib/db"
import { isValidDate } from "@/lib/dates"
import { GOAL_CATEGORIES, GOAL_STATUSES } from "@/lib/utils"

export const dynamic = "force-dynamic"

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const session = await auth()
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const goal = await getGoal(session.user.id, params.id)
  if (!goal) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return NextResponse.json({ goal })
}

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const session = await auth()
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { title, description, category, status, target_date } = await req.json()
  const invalid =
    (title !== undefined && (typeof title !== "string" || !title.trim())) ||
    (description != null && typeof description !== "string") ||
    (category !== undefined && !GOAL_CATEGORIES.includes(category)) ||
    (status !== undefined && !GOAL_STATUSES.includes(status)) ||
    (target_date && (typeof target_date !== "string" || !isValidDate(target_date)))
  if (invalid) return NextResponse.json({ error: "Invalid goal" }, { status: 400 })
  await updateGoal(session.user.id, params.id, {
    title, description, category, status, target_date: target_date === "" ? null : target_date,
  })
  const goal = await getGoal(session.user.id, params.id)
  if (!goal) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return NextResponse.json({ goal })
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const session = await auth()
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  await deleteGoal(session.user.id, params.id)
  return NextResponse.json({ ok: true })
}
