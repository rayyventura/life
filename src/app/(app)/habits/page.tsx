import { auth } from "@/auth"
import AddForm from "@/components/AddForm"
import SubmitButton from "@/components/SubmitButton"
import { addDays, today } from "@/lib/dates"
import { getHabits, type Habit } from "@/lib/habits"
import { addHabit, removeHabit, toggleHabit } from "../actions"

export const metadata = { title: "Habits — life" }

const weekday = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" })

function HabitRow({ habit, days }: { habit: Habit; days: string[] }) {
  const { count, unit } = habit.streak
  return (
    <li className="card record-row">
      <div className="record-main">
        <h2 className="record-title">{habit.name}</h2>
        <p className="hint">
          {habit.times_per_week === 7 ? "Every day" : `${habit.times_per_week}× a week`} ·{" "}
          {count ? `${count} ${unit}${count === 1 ? "" : "s"} in a row` : "No streak yet"}
        </p>
      </div>
      <div className="record-actions">
        {days.map((day) => {
          const done = habit.dates.includes(day)
          return (
            <form key={day} action={toggleHabit}>
              <input type="hidden" name="id" value={habit.id} />
              <input type="hidden" name="date" value={day} />
              <input type="hidden" name="done" value={String(!done)} />
              <button className="day-toggle" aria-pressed={done} aria-label={`${habit.name}, ${day}`}>
                {weekday(day)}
                <strong>{Number(day.slice(8))}</strong>
              </button>
            </form>
          )
        })}
        <form action={removeHabit}>
          <input type="hidden" name="id" value={habit.id} />
          <SubmitButton className="btn btn-ghost" confirm={`Stop tracking "${habit.name}"? Its history is kept.`}>
            Archive
          </SubmitButton>
        </form>
      </div>
    </li>
  )
}

export default async function HabitsPage() {
  const session = await auth()
  const date = today()
  const habits = await getHabits(session!.user.id, date)
  const days = Array.from({ length: 7 }, (_, i) => addDays(date, i - 6))

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Habits</h1>
        <p className="page-subtitle">Small things, done often.</p>
      </div>
      <AddForm action={addHabit}>
        <div className="form-group">
          <label className="label" htmlFor="name">New habit</label>
          <input className="input" id="name" name="name" placeholder="Read for 20 minutes" maxLength={100} required />
        </div>
        <div className="form-group">
          <label className="label" htmlFor="times_per_week">How often</label>
          <select className="input select" id="times_per_week" name="times_per_week" defaultValue="7">
            <option value="7">Every day</option>
            {[6, 5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n}× a week</option>)}
          </select>
        </div>
        <SubmitButton>Add habit</SubmitButton>
      </AddForm>
      {habits.length ? (
        <ul className="record-list">{habits.map((h) => <HabitRow key={h.id} habit={h} days={days} />)}</ul>
      ) : (
        <div className="empty"><p className="empty-text">No habits yet. Start with one.</p></div>
      )}
    </div>
  )
}
