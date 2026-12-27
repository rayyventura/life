import Link from "next/link"
import { auth } from "@/auth"
import { PAGE_SECTIONS, listPages } from "@/lib/pages"
import { categoryLabel, formatDate } from "@/lib/utils"

export const metadata = { title: "Knowledge — life" }

const LABELS: Record<string, string> = { about: "About me", people: "People" }

export default async function KnowledgePage() {
  const session = await auth()
  const pages = await listPages(session!.user.id)

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Knowledge</h1>
        <p className="page-subtitle">What life knows about you. It reads this index before it answers.</p>
      </div>
      {!pages.length && <div className="empty"><p className="empty-text">No pages yet. They appear as you talk about yourself, your people and your plans.</p></div>}
      {PAGE_SECTIONS.map((section) => {
        const group = pages.filter((p) => p.path.startsWith(`${section}/`))
        if (!group.length) return null
        return (
          <section key={section}>
            <h2 className="section-title">{LABELS[section] ?? categoryLabel(section)}</h2>
            <ul className="record-list">
              {group.map((page) => (
                <li key={page.path}>
                  <Link href={`/knowledge/${page.path}`} className="card index-row">
                    <h3 className="record-title">{page.title}</h3>
                    <p className="record-text">{page.description}</p>
                    <p className="hint">Updated {formatDate(page.updated_on)}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
