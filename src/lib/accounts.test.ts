import { afterEach, expect, it } from "vitest"
import { authenticate, registerAccount } from "./accounts"
import { db, ensureSchema } from "./db"

const base = { name: "Test", email: "a@example.com", password: "a long password", code: "test-code" }
let ip = 0
const nextIp = () => `10.0.0.${++ip}`

afterEach(() => {
  process.env.REGISTRATION_CODE = "test-code"
})

it("is closed without a code, and refuses a wrong one", async () => {
  delete process.env.REGISTRATION_CODE
  expect(await registerAccount({ ...base, code: "" }, nextIp())).toMatchObject({ ok: false })
  process.env.REGISTRATION_CODE = "test-code"
  expect(await registerAccount({ ...base, code: "nope" }, nextIp())).toMatchObject({ ok: false })
  expect(await registerAccount({ ...base, password: "short" }, nextIp())).toMatchObject({ ok: false })
  await ensureSchema()
  expect((await db.execute("SELECT * FROM users")).rows).toHaveLength(0)
})

it("gives the same id on every sign-in, whatever the email's case", async () => {
  const created = await registerAccount(base, nextIp())
  if (!created.ok) throw new Error(created.error)
  const first = await authenticate("a@example.com", base.password, nextIp())
  const second = await authenticate(" A@Example.com ", base.password, nextIp())
  expect(first?.id).toBe(created.user.id)
  expect(second?.id).toBe(created.user.id)
  expect(await authenticate("a@example.com", "wrong password", nextIp())).toBeNull()
  expect(await authenticate("nobody@example.com", base.password, nextIp())).toBeNull()
})

it("can't be registered twice, and the first password stays", async () => {
  expect(await registerAccount({ ...base, password: "another password" }, nextIp())).toMatchObject({ ok: false })
  expect(await authenticate(base.email, "another password", nextIp())).toBeNull()
  expect(await authenticate(base.email, base.password, nextIp())).not.toBeNull()
})

it("keeps the id of someone who was here before passwords", async () => {
  await db.execute("INSERT INTO users (id, email, name) VALUES ('old-id', 'old@example.com', 'Old')")
  const result = await registerAccount({ ...base, email: "old@example.com" }, nextIp())
  expect(result).toMatchObject({ ok: true, user: { id: "old-id" } })
})

it("stops guessing, even once the guess is right", async () => {
  const from = nextIp()
  for (let i = 0; i < 8; i++) expect(await authenticate(base.email, "wrong password", from)).toBeNull()
  expect(await authenticate(base.email, base.password, from)).toBeNull()
  expect(await authenticate(base.email, base.password, nextIp())).not.toBeNull()
})
