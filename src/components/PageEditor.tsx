"use client"

import { useState } from "react"
import { saveManually } from "@/app/(app)/actions"
import type { Page } from "@/lib/pages"
import SubmitButton from "./SubmitButton"

export default function PageEditor({ page }: { page: Page }) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!open) return <button type="button" className="btn btn-outline" onClick={() => setOpen(true)}>Edit</button>

  return (
    <form
      className="card record-form page-editor"
      action={async (form) => {
        const problem = await saveManually("write_page", form).catch(() => "This couldn't be saved. Check your connection and try again.")
        setError(problem)
        if (!problem) setOpen(false)
      }}
    >
      <input type="hidden" name="path" value={page.path} />
      <input type="hidden" name="version" value={page.version} />
      <div className="form-group wide">
        <label className="label" htmlFor="page-title">Title</label>
        <input className="input" id="page-title" name="title" defaultValue={page.title} required />
      </div>
      <div className="form-group wide">
        <label className="label" htmlFor="page-description">What it covers, in one sentence</label>
        <input className="input" id="page-description" name="description" defaultValue={page.description} required />
      </div>
      <div className="form-group wide">
        <label className="label" htmlFor="page-body">Page</label>
        <textarea className="textarea" id="page-body" name="body" defaultValue={page.body} rows={14} required />
      </div>
      {error && <p className="form-error wide" role="alert">{error}</p>}
      <div className="record-actions wide">
        <SubmitButton>Save</SubmitButton>
        <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  )
}
