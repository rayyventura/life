import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"
import { db, ensureSchema } from "./db"
import { ASK_RAY_I, TOOLS } from "./mcp/tools"
import { UNDO_WINDOW_MS, canAskRayI, claimRayIRequest, createRayIRequest, finishRayIRequest, isRayIBridge, listRayIRequests, reportRayIStart } from "./ray-i"
import { runWithReceipt, undoAction } from "./undo"

const TOKEN = "t".repeat(32)
const later = () => Date.now() + UNDO_WINDOW_MS

beforeAll(async () => {
  await ensureSchema()
  await db.execute("INSERT INTO users (id, email) VALUES ('ana', 'ana@example.com'), ('ben', 'ben@example.com')")
})
beforeEach(async () => {
  vi.stubEnv("RAY_I_TOKEN", TOKEN)
  vi.stubEnv("RAY_I_EMAIL", "Ana@example.com")
  await db.execute("DELETE FROM ray_i_requests")
})
afterEach(() => vi.unstubAllEnvs())

it("is open only to the owner, and to nobody until it is set up", () => {
  expect(canAskRayI("ana@example.com")).toBe(true)
  expect(canAskRayI("ben@example.com")).toBe(false)
  expect(canAskRayI(null)).toBe(false)
  expect(isRayIBridge(`Bearer ${TOKEN}`)).toBe(true)
  expect(isRayIBridge(`Bearer ${TOKEN}x`)).toBe(false)
  expect(isRayIBridge(null)).toBe(false)

  vi.stubEnv("RAY_I_TOKEN", "short")
  expect(isRayIBridge("Bearer short")).toBe(false)
  expect(canAskRayI("ana@example.com")).toBe(false)
  vi.stubEnv("RAY_I_TOKEN", TOKEN)
  vi.stubEnv("RAY_I_EMAIL", "")
  expect(canAskRayI("")).toBe(false)
})

it("hands over each of the owner's requests once, after the time to undo", async () => {
  await createRayIRequest("ben", "Not allowed")
  const id = await createRayIRequest("ana", "Build it")
  expect(await claimRayIRequest()).toBeNull()
  expect(await claimRayIRequest(later())).toMatchObject({ id, request: "Build it", signature: expect.stringMatching(/^[0-9a-f]{64}$/) })
  expect(await claimRayIRequest(later())).toBeNull()

  await reportRayIStart(id, { link: "https://t3.example/thread" })
  expect(await finishRayIRequest("ben", id, "Forged")).toBe(false)
  expect(await finishRayIRequest("ana", id, "PR opened")).toBe(true)
  expect(await listRayIRequests("ana")).toMatchObject([{ status: "done", result: "PR opened", link: "https://t3.example/thread" }])
})

it("can be undone until it starts", async () => {
  const ask = async () => {
    const args = { request: "Build it" }
    return (await runWithReceipt("ana", "talk", "ask_ray_i", args, () => ASK_RAY_I.run("ana", args))).receipt!.id
  }
  expect(await undoAction("ana", await ask())).toEqual({ ok: true })
  expect(await claimRayIRequest(later())).toBeNull()

  const started = await ask()
  await claimRayIRequest(later())
  expect(await undoAction("ana", started)).toMatchObject({ ok: false, error: expect.stringContaining("already started") })
})

it("isn't offered to connected apps", () => {
  expect(TOOLS.map((t) => t.name)).not.toContain("ask_ray_i")
})
