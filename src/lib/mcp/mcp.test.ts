import { beforeAll, expect, it } from "vitest"
import { db, ensureSchema, getJournalEntryByDate } from "../db"
import {
  createAuthCode, exchangeCode, listConnections, refreshTokens, registerClient, revokeConnection, sha256, validateAuthorizeRequest, verifyAccessToken,
} from "../oauth"
import { handleRpc } from "./protocol"
import { TOOLS } from "./tools"

const redirectUri = "https://app.example/callback"
const codeVerifier = "v".repeat(50)
let clientId: string

beforeAll(async () => {
  await ensureSchema()
  await db.execute("INSERT INTO users (id, email) VALUES ('ana', 'ana@example.com'), ('ben', 'ben@example.com')")
  clientId = await registerClient([redirectUri], "Test app")
})

const request = () => ({ clientId, redirectUri, codeChallenge: sha256(codeVerifier) })
const connect = async (user = "ana") =>
  exchangeCode({ code: await createAuthCode(user, request()), clientId, redirectUri, codeVerifier })

async function call(user: string, name: string, args: object = {}) {
  const res = (await handleRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, user)) as {
    result: { isError: boolean; structuredContent: any; content: [{ text: string }] }
  }
  return res.result
}

it("refuses unknown apps and addresses that weren't registered", async () => {
  expect(await validateAuthorizeRequest(request())).not.toBeNull()
  expect(await validateAuthorizeRequest({ ...request(), clientId: "nope" })).toBeNull()
  expect(await validateAuthorizeRequest({ ...request(), redirectUri: `${redirectUri}/x` })).toBeNull()
  expect(await validateAuthorizeRequest({ ...request(), codeChallenge: "" })).toBeNull()
})

it("accepts a code once, with the right proof", async () => {
  const code = await createAuthCode("ana", request())
  const tokens = await exchangeCode({ code, clientId, redirectUri, codeVerifier })
  expect(await verifyAccessToken(tokens.access_token)).toBe("ana")
  expect(await verifyAccessToken(tokens.refresh_token)).toBeNull()
  await expect(exchangeCode({ code, clientId, redirectUri, codeVerifier })).rejects.toThrow()

  const other = await createAuthCode("ana", request())
  await expect(exchangeCode({ code: other, clientId, redirectUri, codeVerifier: "wrong" })).rejects.toThrow("PKCE")
})

it("cuts the connection when an old refresh token comes back", async () => {
  const first = await connect()
  const second = await refreshTokens({ refreshToken: first.refresh_token, clientId })
  expect(await verifyAccessToken(second.access_token)).toBe("ana")
  await expect(refreshTokens({ refreshToken: first.refresh_token, clientId })).rejects.toThrow("already used")
  expect(await verifyAccessToken(second.access_token)).toBeNull()
})

it("lets only the owner disconnect an app", async () => {
  const tokens = await connect("ben")
  const [{ grantId }] = await listConnections("ben")
  await revokeConnection("ana", grantId)
  expect(await verifyAccessToken(tokens.access_token)).toBe("ben")
  await revokeConnection("ben", grantId)
  expect(await verifyAccessToken(tokens.access_token)).toBeNull()
  expect(await listConnections("ben")).toEqual([])
})

it("stores no usable tokens", async () => {
  const tokens = await connect()
  const { rows } = await db.execute("SELECT * FROM oauth_tokens")
  expect(JSON.stringify(rows)).not.toContain(tokens.access_token)
})

it("answers the MCP basics and offers no way to delete", async () => {
  expect(await handleRpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } }, "ana")).toMatchObject({
    result: { protocolVersion: "2025-03-26" },
  })
  expect(await handleRpc({ jsonrpc: "2.0", method: "notifications/initialized" }, "ana")).toBeNull()
  expect(await handleRpc("junk", "ana")).toMatchObject({ error: { code: -32600 } })
  expect(TOOLS.filter((t) => /delete|remove/.test(t.name))).toEqual([])
})

it("adds to a journal day and never writes over it", async () => {
  await call("ana", "write_journal", { date: "2026-01-14", title: "First", body: "Morning", tags: ["a"] })
  await call("ana", "write_journal", { date: "2026-01-14", title: "Second", body: "Evening", tags: ["b"] })
  expect(await getJournalEntryByDate("ana", "2026-01-14")).toMatchObject({ title: "First", body: "Morning\n\nEvening", tags: '["a","b"]' })
})

it("tracks a habit from start to streak", async () => {
  const { structuredContent } = await call("ana", "create_habit", { name: "Read" })
  const logged = await call("ana", "log_habit", { habit_id: structuredContent.id })
  expect(logged.structuredContent.streak).toEqual({ count: 1, unit: "day" })
})

it("keeps one person's data from another", async () => {
  const goal = (await call("ana", "create_goal", { title: "Mine", category: "learning" })).structuredContent
  expect((await call("ben", "update_goal", { goal_id: goal.id, title: "Taken" })).isError).toBe(true)
  expect((await call("ben", "add_milestone", { goal_id: goal.id, title: "Step" })).isError).toBe(true)
  expect((await call("ben", "list_goals")).structuredContent).toEqual({ goals: [] })
  expect((await call("ben", "list_journal")).structuredContent).toEqual({ entries: [] })
})

it("explains bad input instead of saving it", async () => {
  expect((await call("ana", "create_goal", { title: "x", category: "nope" })).content[0].text).toContain("category must be one of")
  expect((await call("ana", "log_habit", { habit_id: "x", date: "2026-02-30" })).content[0].text).toContain("real date")
  expect((await call("ana", "add_achievement", {})).content[0].text).toBe("title is required")
})
