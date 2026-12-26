"use server"

import { AuthError } from "next-auth"
import { headers } from "next/headers"
import { signIn } from "@/auth"
import { registerAccount } from "@/lib/accounts"
import { clientIp } from "@/lib/rate-limit"
import { safeReturnPath } from "@/lib/redirects"

export interface FormState {
  error?: string
}

const field = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === "string" ? value : ""
}

async function enter(email: string, password: string, form: FormData): Promise<FormState> {
  try {
    await signIn("credentials", { email, password, redirectTo: safeReturnPath(form.get("callbackUrl")) })
    return {}
  } catch (e) {
    // A successful sign-in also throws, to redirect, and must pass through.
    if (e instanceof AuthError) return { error: "Email or password is wrong, or there were too many attempts. Try again in a few minutes." }
    throw e
  }
}

export async function login(_state: FormState, form: FormData): Promise<FormState> {
  return enter(field(form, "email"), field(form, "password"), form)
}

export async function register(_state: FormState, form: FormData): Promise<FormState> {
  const email = field(form, "email")
  const password = field(form, "password")
  const result = await registerAccount(
    { name: field(form, "name"), email, password, code: field(form, "code") },
    clientIp(headers())
  )
  return result.ok ? enter(email, password, form) : { error: result.error }
}
