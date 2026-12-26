import { headers } from "next/headers"
import { auth } from "@/auth"
import SubmitButton from "@/components/SubmitButton"
import { originOf } from "@/lib/http"
import { listConnections } from "@/lib/oauth"
import { formatDate } from "@/lib/utils"
import { disconnectApp } from "../actions"

export const metadata = { title: "Settings — life" }

export default async function SettingsPage() {
  const session = await auth()
  const connections = await listConnections(session!.user.id)

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Settings</h1>
        <p className="page-subtitle">Signed in as {session!.user.email}</p>
      </div>
      <section className="card">
        <h2 className="record-title">Connect an AI app</h2>
        <p className="record-text">Add this address as a custom connector in Claude, or any app that supports MCP. You&apos;ll sign in here and choose whether to allow it.</p>
        <p className="mono" style={{ marginTop: "0.75rem", overflowWrap: "anywhere" }}>{originOf(headers())}/mcp</p>
      </section>
      <h2 className="section-title">Connected apps</h2>
      {connections.length ? (
        <ul className="record-list">
          {connections.map((c) => (
            <li key={c.grantId} className="card record-row">
              <div className="record-main">
                <h3 className="record-title">{c.name}</h3>
                <p className="hint">
                  Connected {formatDate(new Date(c.connectedAt))}
                  {c.lastUsedAt ? ` · last used ${formatDate(new Date(c.lastUsedAt))}` : " · not used yet"}
                </p>
              </div>
              <form action={disconnectApp}>
                <input type="hidden" name="id" value={c.grantId} />
                <SubmitButton className="btn btn-danger" confirm={`Disconnect ${c.name}?`}>Disconnect</SubmitButton>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hint">No apps connected.</p>
      )}
    </div>
  )
}
