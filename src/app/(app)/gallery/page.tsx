import { auth } from "@/auth"
import { getPhotos, getJournalEntries } from "@/lib/db"
import Gallery from "@/components/Gallery"
import SubmitButton from "@/components/SubmitButton"
import { listDocuments } from "@/lib/files"
import { formatDate } from "@/lib/utils"
import { removeDocument } from "../actions"

export default async function GalleryPage() {
  const session = await auth()
  const userId = session!.user.id
  const [photos, entries, documents] = await Promise.all([
    getPhotos(userId),
    getJournalEntries(userId),
    listDocuments(userId),
  ])

  const entryMap = new Map(entries.map((e) => [e.id, e]))
  const enrichedPhotos = photos.map((p) => {
    const entry = p.entry_id ? entryMap.get(p.entry_id) : undefined
    return {
      ...p,
      entry_date: entry?.date,
      entry_title: entry?.title ?? undefined,
    }
  })

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Gallery</h1>
        <p className="page-subtitle">{photos.length} memor{photos.length !== 1 ? "ies" : "y"} captured.</p>
      </div>
      <Gallery photos={enrichedPhotos} />
      {documents.length > 0 && (
        <section style={{ marginTop: "3rem" }}>
          <h2 className="section-title">Documents</h2>
          <ul className="record-list">
            {documents.map((d) => (
              <li key={d.id} id={d.id} className="card record-row">
                <div className="record-main">
                  <h3 className="record-title">{d.name}</h3>
                  <p className="hint">
                    {formatDate(new Date(d.created_at))}
                    {d.filed_href && <> · Filed with <a href={d.filed_href} style={{ textDecoration: "underline" }}>{d.filed_text ?? "an entry"}</a></>}
                  </p>
                </div>
                <div className="record-actions">
                  <a href={`/api/files/${d.id}`} className="btn btn-outline" download>Download</a>
                  <form action={removeDocument}>
                    <input type="hidden" name="id" value={d.id} />
                    <SubmitButton className="btn btn-danger" confirm={`Delete "${d.name}"? This can't be undone.`}>Delete</SubmitButton>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
