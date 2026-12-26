"use client"

import { useRef } from "react"

/** A form that empties itself once its record is saved. */
export default function AddForm({ action, children }: { action: (form: FormData) => Promise<void>; children: React.ReactNode }) {
  const ref = useRef<HTMLFormElement>(null)
  return (
    <form
      ref={ref}
      className="card record-form"
      action={async (form) => {
        await action(form)
        ref.current?.reset()
      }}
    >
      {children}
    </form>
  )
}
