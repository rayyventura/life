import { auth } from "@/auth"
import SubmitButton from "@/components/SubmitButton"
import { getLearningItems, type LearningStatus } from "@/lib/growth"
import { formatDate } from "@/lib/utils"
import { moveLearning, removeLearning } from "../actions"

export const metadata = { title: "Learning — life" }

const SECTIONS: Array<{ status: LearningStatus; title: string; next: LearningStatus; action: string }> = [
  { status: "in_progress", title: "Learning now", next: "done", action: "Mark done" },
  { status: "planned", title: "Up next", next: "in_progress", action: "Start" },
  { status: "done", title: "Done", next: "in_progress", action: "Reopen" },
]

export default async function LearningPage() {
  const session = await auth()
  const items = await getLearningItems(session!.user.id)

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Learning</h1>
        <p className="page-subtitle">Books, courses and topics, and what you took from them.</p>
      </div>
      {!items.length && <div className="empty"><p className="empty-text">Nothing here yet. Tell life what you're reading or studying.</p></div>}
      {SECTIONS.map(({ status, title, next, action }) => {
        const group = items.filter((i) => i.status === status)
        if (!group.length) return null
        return (
          <section key={status}>
            <h2 className="section-title">{title}</h2>
            <ul className="record-list">
              {group.map((item) => (
                <li key={item.id} id={item.id} className="card record-row">
                  <div className="record-main">
                    <h3 className="record-title">{item.title}</h3>
                    <p className="hint">{item.kind}{item.completed_on && ` · finished ${formatDate(item.completed_on)}`}</p>
                    {item.notes && <p className="record-text">{item.notes}</p>}
                  </div>
                  <div className="record-actions">
                    <form action={moveLearning}>
                      <input type="hidden" name="id" value={item.id} />
                      <input type="hidden" name="status" value={next} />
                      <SubmitButton className="btn btn-outline">{action}</SubmitButton>
                    </form>
                    <form action={removeLearning}>
                      <input type="hidden" name="id" value={item.id} />
                      <SubmitButton className="btn btn-danger" confirm={`Delete "${item.title}"?`}>Delete</SubmitButton>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
