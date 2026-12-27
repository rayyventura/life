"use client"

import { useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import styles from "./Gallery.module.css"
import { formatDateShort } from "@/lib/utils"
import type { Photo } from "@/lib/db"

interface GalleryPhoto extends Photo {
  entry_date?: string
  entry_title?: string
}

export default function Gallery({ photos }: { photos: GalleryPhoto[] }) {
  const [lightbox, setLightbox] = useState<GalleryPhoto | null>(null)
  const router = useRouter()

  const remove = async (id: string) => {
    if (!window.confirm("Delete this photo? This can't be undone.")) return
    const res = await fetch(`/api/photos?id=${id}`, { method: "DELETE" }).catch(() => null)
    if (!res?.ok) return window.alert("The photo couldn't be deleted. Try again.")
    setLightbox(null)
    router.refresh()
  }

  if (!photos.length) {
    return (
      <div className="empty">
        <span className="empty-icon">▣</span>
        <p className="empty-text">No memories yet. Add photos in the chat, or to a journal entry.</p>
        <Link href="/journal" className="btn btn-outline">Go to Journal</Link>
      </div>
    )
  }

  return (
    <>
      {lightbox && (
        <div className="modal-backdrop" onClick={() => setLightbox(null)}>
          <div className={styles.lightbox} onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setLightbox(null)} style={{ position: "absolute", top: "1rem", right: "1rem" }}>×</button>
            <div className={styles.lightboxImg}>
              <Image
                unoptimized
                src={`/api/photos/${lightbox.id}/file`}
                alt={lightbox.caption ?? "Memory"}
                fill
                style={{ objectFit: "contain" }}
              />
            </div>
            <div className={styles.lightboxMeta}>
              {lightbox.caption && <p className={styles.lightboxCaption}>{lightbox.caption}</p>}
              {lightbox.entry_date && (
                <Link href={`/journal/${lightbox.entry_date}`} className={styles.lightboxLink}>
                  {lightbox.entry_title ?? formatDateShort(lightbox.entry_date)} →
                </Link>
              )}
              <span className={styles.lightboxDate}>{formatDateShort(lightbox.created_at)}</span>
              <button type="button" className="btn btn-danger" onClick={() => remove(lightbox.id)}>Delete</button>
            </div>
          </div>
        </div>
      )}

      <div className={styles.grid}>
        {photos.map((photo, i) => (
          <div
            key={photo.id}
            id={photo.id}
            className={styles.item}
            style={{ animationDelay: `${i * 0.04}s` }}
            onClick={() => setLightbox(photo)}
          >
            <div className={styles.imgWrap}>
              <Image
                unoptimized
                src={`/api/photos/${photo.id}/file`}
                alt={photo.caption ?? "Memory"}
                fill
                sizes="(max-width: 600px) 50vw, 25vw"
                style={{ objectFit: "cover" }}
              />
              <div className={styles.overlay}>
                <span className={styles.viewIcon}>↗</span>
                {photo.entry_date && (
                  <span className={styles.overlayDate}>{formatDateShort(photo.entry_date)}</span>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  )
}
