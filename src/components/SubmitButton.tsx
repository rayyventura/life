"use client"

import { useFormStatus } from "react-dom"

/** A form's submit button. With `confirm`, it asks first. */
export default function SubmitButton({
  children,
  className = "btn btn-gold",
  confirm,
}: {
  children: React.ReactNode
  className?: string
  confirm?: string
}) {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      className={className}
      disabled={pending}
      onClick={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault()
      }}
    >
      {children}
    </button>
  )
}
