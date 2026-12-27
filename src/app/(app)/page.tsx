import { auth } from "@/auth"
import AIChat from "@/components/AIChat"
import Dashboard from "@/components/Dashboard"
import RayIJobs from "@/components/RayIJobs"
import { listRayIRequests } from "@/lib/ray-i"

export default async function HomePage() {
  const session = await auth()
  const name = session?.user?.name ?? "Friend"
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "2rem" }}>
      <AIChat userName={name} />
      <RayIJobs requests={await listRayIRequests(session!.user.id, 3)} />
      <Dashboard userName={name} />
    </div>
  )
}
