import AuthForm from "../AuthForm"
import { safeReturnPath } from "@/lib/redirects"

export const metadata = { title: "Create account — life" }

export default function Page({ searchParams }: { searchParams: { callbackUrl?: string | string[] } }) {
  return <AuthForm mode="register" callbackUrl={safeReturnPath(searchParams.callbackUrl)} />
}
