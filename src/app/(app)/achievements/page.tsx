import { auth } from "@/auth"
import SubmitButton from "@/components/SubmitButton"
import { getAchievements } from "@/lib/growth"
import { formatDate } from "@/lib/utils"
import { removeAchievement } from "../actions"

export const metadata = { title: "Achievements — life" }

export default async function AchievementsPage() {
  const session = await auth()
  const achievements = await getAchievements(session!.user.id)

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Achievements</h1>
        <p className="page-subtitle">Tell life about a win while you still remember the details.</p>
      </div>
      {achievements.length ? (
        <ul className="record-list">
          {achievements.map((a) => (
            <li key={a.id} id={a.id} className="card record-row">
              <div className="record-main">
                <h2 className="record-title">{a.title}</h2>
                <p className="hint">{formatDate(a.date)}{a.skills && ` · ${a.skills}`}</p>
                {a.story && <p className="record-text">{a.story}</p>}
                {a.impact && <p className="record-text"><strong>Impact:</strong> {a.impact}</p>}
              </div>
              <form action={removeAchievement}>
                <input type="hidden" name="id" value={a.id} />
                <SubmitButton className="btn btn-danger" confirm={`Delete "${a.title}"?`}>Delete</SubmitButton>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty"><p className="empty-text">Nothing recorded yet. Tell life about something you're proud of.</p></div>
      )}
    </div>
  )
}
