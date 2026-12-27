"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { saveManually } from "@/app/(app)/actions"
import { LIFE_CHANGED, GOAL_CATEGORIES, categoryLabel } from "@/lib/utils"
import SubmitButton from "./SubmitButton"

type Option = readonly [value: string, label: string]
interface Field {
  name: string
  label: string
  type?: "text" | "long" | "date"
  options?: readonly Option[]
  required?: boolean
}

const CATEGORIES: Option[] = GOAL_CATEGORIES.map((c) => [c, categoryLabel(c)])

const KINDS: Array<{ tool: string; label: string; fields: Field[] }> = [
  {
    tool: "create_goal",
    label: "Goal",
    fields: [
      { name: "title", label: "Goal", required: true },
      { name: "category", label: "Category", options: CATEGORIES },
      { name: "target_date", label: "Target date", type: "date" },
      { name: "description", label: "Why it matters", type: "long" },
    ],
  },
  {
    tool: "add_milestone",
    label: "Milestone",
    fields: [
      { name: "goal_id", label: "Goal", options: [] },
      { name: "title", label: "Milestone", required: true },
    ],
  },
  {
    tool: "create_habit",
    label: "Habit",
    fields: [
      { name: "name", label: "Habit", required: true },
      {
        name: "times_per_week",
        label: "How often",
        options: [["7", "Every day"], ...[6, 5, 4, 3, 2, 1].map((n): Option => [String(n), `${n}× a week`])],
      },
    ],
  },
  {
    tool: "add_learning",
    label: "Learning",
    fields: [
      { name: "title", label: "Title", required: true },
      { name: "kind", label: "Kind", options: [["book", "Book"], ["course", "Course"], ["topic", "Topic"], ["article", "Article"]] },
      { name: "notes", label: "Notes", type: "long" },
    ],
  },
  {
    tool: "add_achievement",
    label: "Achievement",
    fields: [
      { name: "title", label: "What you achieved", required: true },
      { name: "date", label: "Date", type: "date", required: true },
      { name: "story", label: "The situation and what you did", type: "long" },
      { name: "impact", label: "What changed because of it", type: "long" },
      { name: "skills", label: "Skills shown" },
    ],
  },
  {
    tool: "add_relationship_note",
    label: "Note about someone",
    fields: [
      { name: "person", label: "Who", required: true },
      { name: "date", label: "Date", type: "date", required: true },
      { name: "note", label: "Note", type: "long", required: true },
    ],
  },
  {
    tool: "write_page",
    label: "Knowledge page",
    fields: [
      { name: "title", label: "Title", required: true },
      { name: "section", label: "Section", options: [["about", "About me"], ["people", "People"], ...CATEGORIES] },
      { name: "description", label: "What it covers, in one sentence", required: true },
      { name: "body", label: "Page", type: "long", required: true },
    ],
  },
]

/** The + button. Talking is the main way in, so every form lives here. */
export default function ManualEntry({ today }: { today: string }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [tool, setTool] = useState<string | null>(null)
  const [goals, setGoals] = useState<Option[]>([])
  const [error, setError] = useState<string | null>(null)
  const kind = KINDS.find((k) => k.tool === tool)
  const needsGoal = tool === "add_milestone" && !goals.length

  const open = () => {
    setTool(null)
    setError(null)
    dialog.current?.showModal()
  }

  const choose = async (next: string) => {
    setError(null)
    if (next === "add_milestone") {
      const res = await fetch("/api/goals").catch(() => null)
      if (!res?.ok) return setError("Your goals couldn't be loaded. Try again.")
      const data = (await res.json()) as { goals: Array<{ id: string; title: string; status: string }> }
      setGoals(data.goals.filter((g) => g.status === "active").map((g) => [g.id, g.title]))
    }
    setTool(next)
  }

  const save = async (form: FormData) => {
    const problem = await saveManually(tool!, form).catch(() => "This couldn't be saved. Check your connection and try again.")
    setError(problem)
    if (problem) return
    window.dispatchEvent(new Event(LIFE_CHANGED))
    dialog.current?.close()
  }

  return (
    <div className="topbar">
      <button type="button" className="add-button" onClick={open} aria-label="Add something by hand" title="Add something by hand">
        +
      </button>

      <dialog ref={dialog} className="modal" aria-labelledby="manual-heading">
        <div className="modal-header">
          <h2 className="modal-title" id="manual-heading">{kind ? kind.label : "Add by hand"}</h2>
          <button type="button" className="modal-close" aria-label="Close" onClick={() => dialog.current?.close()}>×</button>
        </div>

        {!kind && (
          <div className="add-choices">
            <Link href={`/journal/${today}`} className="btn btn-outline" onClick={() => dialog.current?.close()}>Journal entry</Link>
            {KINDS.map((k) => (
              <button key={k.tool} type="button" className="btn btn-outline" onClick={() => choose(k.tool)}>{k.label}</button>
            ))}
          </div>
        )}

        {kind && needsGoal && <p className="hint">You have no active goals yet. Add a goal first.</p>}
        {kind && !needsGoal && (
          <form key={kind.tool} action={save} className="record-form">
            {kind.fields.map(({ name, label, type = "text", options, required }) => {
              const props = { id: `manual-${name}`, name, required }
              return (
                <div key={name} className={`form-group ${type === "long" ? "wide" : ""}`}>
                  <label className="label" htmlFor={props.id}>{label}</label>
                  {options ? (
                    <select {...props} className="input select">
                      {(name === "goal_id" ? goals : options).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
                    </select>
                  ) : type === "long" ? (
                    <textarea {...props} className="textarea" />
                  ) : (
                    <input {...props} type={type} className="input" defaultValue={name === "date" ? today : undefined} />
                  )}
                </div>
              )
            })}
            <SubmitButton>Save</SubmitButton>
          </form>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
      </dialog>
    </div>
  )
}
