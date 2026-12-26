import { redirect } from "next/navigation"
import { auth } from "@/auth"
import { validateAuthorizeRequest } from "@/lib/oauth"
import styles from "../../(auth)/login/login.module.css"

export const dynamic = "force-dynamic"
export const metadata = { title: "Connect an app — life" }

type Params = Record<string, string | string[] | undefined>
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? ""

export default async function AuthorizePage({ searchParams }: { searchParams: Params }) {
  const get = (name: string) => first(searchParams[name])
  const session = await auth()
  if (!session?.user?.id) {
    const query = new URLSearchParams(Object.keys(searchParams).map((k) => [k, get(k)]))
    redirect(`/login?callbackUrl=${encodeURIComponent(`/oauth/authorize?${query}`)}`)
  }

  const request = { clientId: get("client_id"), redirectUri: get("redirect_uri"), codeChallenge: get("code_challenge") }
  const supported = get("response_type") === "code" && get("code_challenge_method") === "S256"
  const client = supported ? await validateAuthorizeRequest(request) : null

  if (!client) {
    return (
      <div className={styles.page}>
        <main className={styles.card}>
          <h1 className="modal-title">This connection request isn&apos;t valid</h1>
          <p className={styles.footer}>Go back to the app and try connecting again.</p>
        </main>
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <main className={styles.card}>
        <div className={styles.logo}>life.</div>
        <h1 className={styles.sub}>Let {client.clientName ?? "an app"} use your life?</h1>
        <p className="hint">Signed in as {session.user.email}</p>
        <div className={styles.divider} />
        <p className="record-text" style={{ textAlign: "left" }}>
          It will be able to read, add to and update your goals, journal, relationship notes, habits, learning and
          achievements. You can disconnect it in Settings.
        </p>
        <p className="hint" style={{ margin: "1rem 0", textAlign: "left" }}>
          You&apos;ll be sent to <strong>{new URL(request.redirectUri).host}</strong>. Only allow this if you started it.
        </p>
        <form action="/oauth/decision" method="post" className="record-actions" style={{ justifyContent: "center" }}>
          <input type="hidden" name="client_id" value={request.clientId} />
          <input type="hidden" name="redirect_uri" value={request.redirectUri} />
          <input type="hidden" name="code_challenge" value={request.codeChallenge} />
          <input type="hidden" name="state" value={get("state")} />
          <button className="btn btn-outline" name="decision" value="deny">Cancel</button>
          <button className="btn btn-gold" name="decision" value="allow">Allow</button>
        </form>
      </main>
    </div>
  )
}
