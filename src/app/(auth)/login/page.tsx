import AuthForm from "../AuthForm"
import { safeReturnPath } from "@/lib/redirects"

export const metadata = { title: "Sign in — life" }

export default function Page({ searchParams }: { searchParams: { callbackUrl?: string | string[] } }) {
  return <AuthForm mode="login" callbackUrl={safeReturnPath(searchParams.callbackUrl)} />
}
