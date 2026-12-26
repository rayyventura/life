import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll } from "vitest"

// Every test file gets its own throwaway database. Never the real one.
const dir = mkdtempSync(join(tmpdir(), "life-test-"))
process.env.TURSO_DATABASE_URL = `file:${join(dir, "test.db")}`
delete process.env.TURSO_AUTH_TOKEN
process.env.REGISTRATION_CODE = "test-code"

afterAll(() => rmSync(dir, { recursive: true, force: true }))
