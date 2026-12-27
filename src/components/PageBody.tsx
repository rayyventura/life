import Link from "next/link"
import { Fragment } from "react"
import { isPagePath } from "@/lib/pages"

const INLINE = /(\*\*[^*]+\*\*|\[\[[^\]]+\]\]|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/

function inline(text: string, titles: Map<string, string>) {
  return text.split(INLINE).map((part, i) => {
    const page = part.match(/^\[\[([^\]]+)\]\]$/)?.[1].trim()
    if (page) {
      return isPagePath(page) && titles.has(page) ? <Link key={i} href={`/knowledge/${page}`}>{titles.get(page)}</Link> : <span key={i}>{page}</span>
    }
    const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/)
    if (link) return <a key={i} href={link[2]} target="_blank" rel="noreferrer">{link[1]}</a>
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={i}>{part.slice(2, -2)}</strong>
    return <Fragment key={i}>{part}</Fragment>
  })
}

/** Shows a page's headings, lists, bold text and links. Everything else stays plain text, so HTML in a page is never run. */
export default function PageBody({ body, titles }: { body: string; titles: Map<string, string> }) {
  const blocks: Array<{ type: "heading" | "list" | "text"; lines: string[] }> = []
  let open = false
  for (const line of body.split("\n")) {
    const heading = line.match(/^#{1,6}\s+(.*)$/)?.[1]
    const item = line.match(/^\s*[-*]\s+(.*)$/)?.[1]
    const type = heading !== undefined ? "heading" : item !== undefined ? "list" : "text"
    if (!line.trim()) {
      open = false
      continue
    }
    const last = blocks[blocks.length - 1]
    if (open && last.type === type && type !== "heading") last.lines.push(item ?? line)
    else blocks.push({ type, lines: [heading ?? item ?? line] })
    open = true
  }

  return (
    <div className="page-body">
      {blocks.map(({ type, lines }, i) => {
        if (type === "heading") return <h2 key={i}>{inline(lines[0], titles)}</h2>
        if (type === "list") return <ul key={i}>{lines.map((line, j) => <li key={j}>{inline(line, titles)}</li>)}</ul>
        return <p key={i}>{inline(lines.join("\n"), titles)}</p>
      })}
    </div>
  )
}
