import { auth } from "@/auth"
import AddForm from "@/components/AddForm"
import SubmitButton from "@/components/SubmitButton"
import { today } from "@/lib/dates"
import { getAchievements } from "@/lib/growth"
import { formatDate } from "@/lib/utils"
import { addAchievement, removeAchievement } from "../actions"

export const metadata = { title: "Achievements — life" }

export default async function AchievementsPage() {
  const session = await auth()
  const achievements = await getAchievements(session!.user.id)

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Achievements</h1>
        <p className="page-subtitle">Write it down while you still remember the details.</p>
      </div>
      <AddForm action={addAchievement}>
        <div className="form-group">
          <label className="label" htmlFor="title">What you achieved</label>
          <input className="input" id="title" name="title" maxLength={500} required />
        </div>
        <div className="form-group">
          <label className="label" htmlFor="date">Date</label>
          <input className="input" id="date" name="date" type="date" defaultValue={today()} style={{ colorScheme: "dark" }} required />
        </div>
        <div className="form-group wide">
          <label className="label" htmlFor="story">The situation and what you did</label>
          <textarea className="textarea" id="story" name="story" maxLength={10000} />
        </div>
        <div className="form-group wide">
          <label className="label" htmlFor="impact">What changed because of it</label>
          <textarea className="textarea" id="impact" name="impact" maxLength={5000} />
        </div>
        <div className="form-group wide">
          <label className="label" htmlFor="skills">Skills shown</label>
          <input className="input" id="skills" name="skills" maxLength={500} />
        </div>
        <SubmitButton>Add achievement</SubmitButton>
      </AddForm>
      {achievements.length ? (
        <ul className="record-list">
          {achievements.map((a) => (
            <li key={a.id} className="card record-row">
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
        <div className="empty"><p className="empty-text">Nothing recorded yet.</p></div>
      )}
    </div>
  )
}
