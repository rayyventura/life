// Collects jobs sent to Ray-I from life and starts them on this Mac. Runs until stopped.
//
//   node --env-file=.env.ray-i scripts/ray-i-bridge.mjs
//
// Needs LIFE_URL, RAY_I_TOKEN (the same as in life), SERRA_DIR and SERRA_PROFILE.
import { execFile } from "node:child_process"
import { createHmac, timingSafeEqual } from "node:crypto"
import { promisify } from "node:util"

const { LIFE_URL, RAY_I_TOKEN, SERRA_DIR, SERRA_PROFILE } = process.env
if (!LIFE_URL || !RAY_I_TOKEN || !SERRA_DIR || !SERRA_PROFILE) {
  console.error("Set LIFE_URL, RAY_I_TOKEN, SERRA_DIR and SERRA_PROFILE.")
  process.exit(1)
}
const run = promisify(execFile)
const EVERY_MS = 20_000

async function life(body) {
  const res = await fetch(new URL("/api/ray-i", LIFE_URL), {
    method: "POST",
    headers: { Authorization: `Bearer ${RAY_I_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
  })
  if (!res.ok) throw new Error(`life answered ${res.status}`)
  return res.json()
}

/** life signs each request with the token, so one written straight into the database is refused. */
function isSigned({ id, request, signature }) {
  const expected = createHmac("sha256", RAY_I_TOKEN).update(`${id}\n${request}`).digest()
  const given = Buffer.from(String(signature), "hex")
  return given.length === expected.length && timingSafeEqual(given, expected)
}

async function start({ id, request }) {
  const task = `${request}\n\n(Sent from the chat in life, request ${id}. When you finish, and the life MCP server is connected, call finish_ray_i_request with this id and the outcome.)`
  const { stdout } = await run("pnpm", ["bot", "task", task, "--profile", SERRA_PROFILE], { cwd: SERRA_DIR, timeout: 180_000 })
  return stdout.trim().split("\n").findLast((line) => /^[a-z][a-z0-9+.-]*:\/\/\S+$/i.test(line))
}

async function collect() {
  const { request } = await life({})
  if (!request) return
  const outcome = !isSigned(request)
    ? { error: "Refused: the request wasn't signed by life." }
    : await start(request).then(
        (link) => ({ link }),
        (err) => {
          console.error(err)
          return { error: "Ray-I couldn't start. See the bridge's output on your Mac." }
        }
      )
  console.log(new Date().toISOString(), request.id, outcome.error ?? "started")
  await life({ id: request.id, ...outcome })
}

console.log(`Collecting Ray-I jobs from ${LIFE_URL}`)
for (;;) {
  await collect().catch((err) => console.error(new Date().toISOString(), err.message))
  await new Promise((done) => setTimeout(done, EVERY_MS))
}
