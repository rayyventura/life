// Moves entries saved under an old user id to an account. Lists what it finds unless --apply is given.
//
//   node --env-file=.env.local scripts/reconnect-entries.mjs
//   node --env-file=.env.local scripts/reconnect-entries.mjs --from <old id> --to <account email> --apply
import { parseArgs } from "node:util"
import { createClient } from "@libsql/client"

const TABLES = ["goals", "milestones", "journal_entries", "photos", "chat_sessions", "relationship_entries"]
const { values } = parseArgs({ options: { from: { type: "string" }, to: { type: "string" }, apply: { type: "boolean" } } })
const db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN })

function stop(message) {
  console.error(message)
  process.exit(1)
}

const found = {}
for (const table of TABLES) {
  const { rows } = await db.execute(
    `SELECT user_id, COUNT(*) AS n FROM ${table} WHERE user_id NOT IN (SELECT id FROM users) GROUP BY user_id`
  )
  for (const r of rows) (found[r.user_id] ??= {})[table] = Number(r.n)
}

if (!values.from) {
  if (!Object.keys(found).length) console.log("Every entry belongs to an account. Nothing to reconnect.")
  else console.table(found)
  process.exit(0)
}

if (!found[values.from]) stop("No unconnected entries have that old id.")
if (!values.to) stop("Add --to <account email>.")
const { rows: [user] } = await db.execute({
  sql: "SELECT u.id FROM users u JOIN credentials c ON c.user_id = u.id WHERE u.email = ?",
  args: [values.to.trim().toLowerCase()],
})
if (!user) stop("No account has that email. Register it first.")

// Nothing is merged or deleted, so a day both sides wrote on ends up with two entries.
const { rows: clashes } = await db.execute({
  sql: "SELECT date FROM journal_entries WHERE user_id = ? AND date IN (SELECT date FROM journal_entries WHERE user_id = ?) ORDER BY date",
  args: [values.from, user.id],
})
if (clashes.length) console.log(`These days will have two journal entries, both listed under Insights: ${clashes.map((c) => c.date).join(", ")}`)

console.table({ [values.from]: found[values.from] })
if (!values.apply) stop("Nothing changed. Add --apply to move these.")
await db.batch(TABLES.map((t) => ({ sql: `UPDATE ${t} SET user_id = ? WHERE user_id = ?`, args: [user.id, values.from] })), "write")
console.log(`Moved to ${values.to}.`)
