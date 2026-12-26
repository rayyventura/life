"use client"

import { useFormState } from "react-dom"
import Link from "next/link"
import SubmitButton from "@/components/SubmitButton"
import { login, register } from "./actions"
import styles from "./login/login.module.css"

export default function AuthForm({ mode, callbackUrl }: { mode: "login" | "register"; callbackUrl: string }) {
  const registering = mode === "register"
  const [state, action] = useFormState(registering ? register : login, {})
  const other = `${registering ? "/login" : "/register"}?callbackUrl=${encodeURIComponent(callbackUrl)}`

  return (
    <div className={styles.page}>
      <main className={styles.card}>
        <div className={styles.logo}>life.</div>
        <p className={styles.tagline}>your second brain</p>
        <h1 className={styles.sub}>{registering ? "Create your account" : "Sign in to continue"}</h1>
        <div className={styles.divider} />
        <form action={action} className={styles.form}>
          <input type="hidden" name="callbackUrl" value={callbackUrl} />
          {registering && (
            <div className="form-group">
              <label className="label" htmlFor="name">Name</label>
              <input className="input" id="name" name="name" autoComplete="name" maxLength={100} required />
            </div>
          )}
          <div className="form-group">
            <label className="label" htmlFor="email">Email</label>
            <input className="input" id="email" name="email" type="email" autoComplete="email" required />
          </div>
          <div className="form-group">
            <label className="label" htmlFor="password">Password</label>
            <input
              className="input"
              id="password"
              name="password"
              type="password"
              autoComplete={registering ? "new-password" : "current-password"}
              minLength={registering ? 12 : undefined}
              maxLength={200}
              required
            />
            {registering && <span className="hint">At least 12 characters.</span>}
          </div>
          {registering && (
            <div className="form-group">
              <label className="label" htmlFor="code">Registration code</label>
              <input className="input" id="code" name="code" type="password" autoComplete="off" required />
            </div>
          )}
          {state.error && <p role="alert" className="form-error">{state.error}</p>}
          <SubmitButton className={`btn btn-gold ${styles.submit}`}>{registering ? "Create account" : "Sign in"}</SubmitButton>
        </form>
        <p className={styles.footer}>
          {registering ? "Already have an account? " : "New here? "}
          <Link href={other}>{registering ? "Sign in" : "Create an account"}</Link>
        </p>
        {registering && <p className={styles.footer}>Used Google before? Register with the same email to keep your entries.</p>}
      </main>
    </div>
  )
}
