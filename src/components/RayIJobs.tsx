import type { RayIRequest, RayIStatus } from "@/lib/ray-i"

const LABELS: Record<RayIStatus, string> = {
  waiting: "Waiting for your Mac",
  started: "Started",
  done: "Done",
  failed: "Didn't start",
}

/** Only links that open a web page or T3. The address comes from the bridge, so it isn't trusted blindly. */
const isSafeLink = (link: string) => /^(https?|t3|t3code):\/\//i.test(link)

export default function RayIJobs({ requests }: { requests: RayIRequest[] }) {
  if (!requests.length) return null
  return (
    <section>
      <h2 className="section-title">Ray-I</h2>
      <ul className="record-list">
        {requests.map((r) => (
          <li key={r.id} id={r.id} className="card record-row">
            <div className="record-main">
              <p className="hint">{LABELS[r.status]}</p>
              <p className="record-text">{r.request}</p>
              {r.result && <p className="record-text"><strong>Result:</strong> {r.result}</p>}
            </div>
            {r.link && isSafeLink(r.link) && <a href={r.link} className="btn btn-outline" target="_blank" rel="noreferrer">Open</a>}
          </li>
        ))}
      </ul>
    </section>
  )
}
