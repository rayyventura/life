import Link from "next/link"
import { notFound } from "next/navigation"
import { auth } from "@/auth"
import PageBody from "@/components/PageBody"
import PageEditor from "@/components/PageEditor"
import SubmitButton from "@/components/SubmitButton"
import { getPage, listPages } from "@/lib/pages"
import { formatDate } from "@/lib/utils"
import { removePage } from "../../../actions"

export const metadata = { title: "Knowledge — life" }

export default async function KnowledgeItemPage({ params }: { params: { section: string; name: string } }) {
  const session = await auth()
  const userId = session!.user.id
  const [page, index] = await Promise.all([getPage(userId, `${params.section}/${params.name}`), listPages(userId)])
  if (!page) notFound()

  return (
    <div>
      <Link href="/knowledge" className="btn btn-ghost">← Knowledge</Link>
      <div className="page-header">
        <h1 className="page-title">{page.title}</h1>
        <p className="page-subtitle">{page.description}</p>
      </div>
      <PageBody body={page.body} titles={new Map(index.map((p) => [p.path, p.title]))} />
      <p className="hint page-updated">Updated {formatDate(page.updated_on)}</p>
      <div className="record-actions">
        <PageEditor key={page.version} page={page} />
        <form action={removePage}>
          <input type="hidden" name="path" value={page.path} />
          <SubmitButton className="btn btn-danger" confirm={`Delete "${page.title}"? This can't be undone.`}>Delete</SubmitButton>
        </form>
      </div>
    </div>
  )
}
