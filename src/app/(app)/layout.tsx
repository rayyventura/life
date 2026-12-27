import { auth } from "@/auth"
import { redirect } from "next/navigation"
import ManualEntry from "@/components/ManualEntry"
import Sidebar from "@/components/Sidebar"
import { today } from "@/lib/dates"

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth()
  if (!session?.user) redirect("/login")

  return (
    <div className="app-shell">
      <Sidebar user={session.user} />
      <main className="main-content">
        <ManualEntry today={today()} />
        {children}
      </main>
    </div>
  )
}
