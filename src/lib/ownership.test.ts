import { beforeAll, expect, it } from "vitest"
import * as data from "./db"
import { createAchievement, createLearningItem, deleteAchievement, deleteLearningItem, getAchievements, getLearningItems, updateLearningItem } from "./growth"
import { archiveHabit, createHabit, getHabits, setHabitDone } from "./habits"

const DAY = "2026-01-14"

beforeAll(async () => {
  await data.ensureSchema()
  await data.db.execute("INSERT INTO users (id, email) VALUES ('ana', 'ana@example.com'), ('ben', 'ben@example.com')")
})

it("keeps goals and milestones to their owner", async () => {
  const goal = await data.createGoal("ana", { title: "Goal", category: "learning" })
  const milestone = (await data.createMilestone(goal.id, "ana", { title: "Step" }))!

  expect(await data.getGoal("ben", goal.id)).toBeNull()
  expect(await data.getMilestones("ben", goal.id)).toEqual([])
  expect(await data.createMilestone(goal.id, "ben", { title: "Mine" })).toBeNull()
  expect(await data.updateMilestone(milestone.id, "ben", { done: true })).toBe(false)
  await data.updateGoal("ben", goal.id, { title: "Changed" })
  await data.deleteGoal("ben", goal.id)

  expect((await data.getGoal("ana", goal.id))?.title).toBe("Goal")
  expect(await data.getMilestones("ana", goal.id)).toMatchObject([{ title: "Step", done: 0 }])
})

it("changes only known goal fields", async () => {
  const goal = await data.createGoal("ana", { title: "Goal", category: "learning" })
  const update = { title: "New", user_id: "ben", "status = 'x' --": "y" }
  await data.updateGoal("ana", goal.id, update)
  expect(await data.getGoal("ana", goal.id)).toMatchObject({ title: "New", user_id: "ana", status: "active" })
})

it("keeps milestone titles when ticking, and clears the date when unticking", async () => {
  const goal = await data.createGoal("ana", { title: "Goal", category: "learning" })
  const { id } = (await data.createMilestone(goal.id, "ana", { title: "Step" }))!
  await data.updateMilestone(id, "ana", { done: true })
  expect(await data.getMilestones("ana", goal.id)).toMatchObject([{ title: "Step", done: 1, completed_at: expect.any(String) }])
  await data.updateMilestone(id, "ana", { done: false })
  expect(await data.getMilestones("ana", goal.id)).toMatchObject([{ done: 0, completed_at: null }])
})

it("keeps journal entries and photos to their owner", async () => {
  const entry = await data.upsertJournalEntry("ana", DAY, { body: "Private" })
  const photo = await data.createPhoto("ana", { url: "https://x.example/p.jpg", entry_id: entry.id })
  expect(await data.getPhoto("ben", photo.id)).toBeNull()
  await data.deleteJournalEntry("ben", entry.id)
  expect(await data.getPhoto("ana", photo.id)).not.toBeNull()
  expect(await data.getJournalEntry("ana", entry.id)).not.toBeNull()
})

it("keeps habits to their owner, and logs a day once", async () => {
  const id = await createHabit("ana", "Read", 7)
  expect(await setHabitDone("ben", id, DAY, true)).toBe(false)
  await setHabitDone("ana", id, DAY, true)
  await setHabitDone("ana", id, DAY, true)
  await archiveHabit("ben", id)
  expect(await getHabits("ana", DAY)).toMatchObject([{ dates: [DAY], streak: { count: 1 } }])
  expect(await getHabits("ben", DAY)).toEqual([])
  await setHabitDone("ana", id, DAY, false)
  expect(await getHabits("ana", DAY)).toMatchObject([{ dates: [] }])
})

it("keeps learning and achievements to their owner", async () => {
  const item = await createLearningItem("ana", { title: "Book", kind: "book", status: "planned", notes: "Good" }, DAY)
  const win = await createAchievement("ana", { title: "Win", date: DAY })
  expect(await updateLearningItem("ben", item, { status: "done" }, DAY)).toBe(false)
  await deleteLearningItem("ben", item)
  await deleteAchievement("ben", win)
  expect(await getAchievements("ana")).toHaveLength(1)

  await updateLearningItem("ana", item, { status: "done" }, DAY)
  expect(await getLearningItems("ana")).toMatchObject([{ status: "done", completed_on: DAY, notes: "Good" }])
  await updateLearningItem("ana", item, { status: "in_progress" }, DAY)
  expect(await getLearningItems("ana")).toMatchObject([{ completed_on: null }])
})
