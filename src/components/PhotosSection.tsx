import { useEffect, useRef, useState } from 'react'
import { useStore } from '../data/store'
import { PHOTO_CAPTIONS } from '../lib/defaults'
import { formatDateTime } from '../lib/dates'
import { downloadFile } from '../lib/documents'
import type { Intervention, PhotoMeta } from '../lib/types'
import { Icon } from './Icon'
import { ZoomableImage } from './ZoomableImage'
import { Button, Section } from './ui'

/** Rubrique « Photos » d'une intervention : prise de vue, galerie, légendes, affichage en grand. */
export function PhotosSection({ intervention: i }: { intervention: Intervention }) {
  const store = useStore()
  const storeRef = useRef(store)
  storeRef.current = store
  const [photos, setPhotos] = useState<PhotoMeta[] | null>(null)
  const [busy, setBusy] = useState(0)
  const [open, setOpen] = useState<string | null>(null)
  const [openWhenReady, setOpenWhenReady] = useState<string | null>(null)
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)

  useEffect(() => storeRef.current.watchPhotos(i.id, setPhotos), [i.id])

  // Après une photo prise avec l'appareil, on l'affiche en grand pour vérifier qu'elle est nette.
  useEffect(() => {
    if (openWhenReady && photos?.some((p) => p.id === openWhenReady)) {
      setOpen(openWhenReady)
      setOpenWhenReady(null)
    }
  }, [photos, openWhenReady])

  const add = async (list: FileList | null, fromCamera: boolean) => {
    const files = [...(list ?? [])].filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name))
    if (!files.length) return
    setBusy(files.length)
    try {
      const ids = await store.addPhotos(i.id, files)
      if (ids.length && !fromCamera) store.notify(ids.length > 1 ? `${ids.length} photos ajoutées.` : 'Photo ajoutée.')
      if (fromCamera && ids.length === 1) setOpenWhenReady(ids[0])
    } finally {
      setBusy(0)
    }
  }

  const index = photos && open ? photos.findIndex((p) => p.id === open) : -1

  return (
    <Section title="Photos" count={photos?.length || undefined}>
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void add(e.target.files, true).finally(() => (e.target.value = ''))} />
      <input ref={gallery} type="file" accept="image/*" multiple className="hidden" onChange={(e) => void add(e.target.files, false).finally(() => (e.target.value = ''))} />
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" icon="camera" className="grow-[3] !px-3 whitespace-nowrap" disabled={busy > 0} onClick={() => camera.current?.click()}>
          Prendre une photo
        </Button>
        <Button icon="image" className="grow-[2] !px-3 whitespace-nowrap" disabled={busy > 0} onClick={() => gallery.current?.click()}>
          Galerie
        </Button>
      </div>
      {busy > 0 && <p className="mt-2 text-sm text-zinc-500">Enregistrement de {busy > 1 ? `${busy} photos` : 'la photo'}…</p>}
      {photos && photos.length > 0 ? (
        <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
          {photos.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => setOpen(p.id)} className="group relative block aspect-square w-full overflow-hidden rounded-xl bg-zinc-200 ring-1 ring-zinc-200 dark:bg-zinc-800 dark:ring-zinc-700">
                <img src={p.thumb} alt={p.caption || 'Photo'} className="size-full object-cover" loading="lazy" />
                {p.caption && (
                  <span className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-1.5 py-1 text-left text-[11px] font-semibold text-white">{p.caption}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        photos && (
          <p className="mt-2 px-1 text-sm text-zinc-500">
            Plaque signalétique, état à la réception, pièce à remplacer… Les photos restent rangées dans cette intervention.
          </p>
        )
      )}
      {photos && index >= 0 && (
        <PhotoViewer photos={photos} index={index} refLabel={i.ref} onIndex={(n) => setOpen(photos[n].id)} onClose={() => setOpen(null)} />
      )}
    </Section>
  )
}

function PhotoViewer({
  photos,
  index,
  refLabel,
  onIndex,
  onClose,
}: {
  photos: PhotoMeta[]
  index: number
  refLabel: string
  onIndex: (n: number) => void
  onClose: () => void
}) {
  const store = useStore()
  const photo = photos[index]
  const [full, setFull] = useState<{ id: string; url: string; blob: Blob } | null>(null)
  const [missing, setMissing] = useState(false)
  const [caption, setCaption] = useState(photo.caption)
  const go = (dir: 1 | -1) => {
    const n = index + dir
    if (n >= 0 && n < photos.length) onIndex(n)
  }

  useEffect(() => setCaption(photo.caption), [photo.id, photo.caption])

  // Légende tapée mais pas encore validée : enregistrée en changeant de photo ou en fermant.
  const typed = useRef<{ id: string; value: string; original: string } | null>(null)
  const storeRef = useRef(store)
  storeRef.current = store
  useEffect(
    () => () => {
      const t = typed.current
      if (t && t.value.trim() !== t.original) storeRef.current.setPhotoCaption(t.id, t.value)
      typed.current = null
    },
    [photo.id],
  )

  // Image en grand : chargée à l'ouverture (la vignette s'affiche en attendant).
  useEffect(() => {
    let url: string | null = null
    let cancelled = false
    setMissing(false)
    void store.loadPhoto(photo.id).then((blob) => {
      if (cancelled) return
      if (!blob) return setMissing(true)
      url = URL.createObjectURL(blob)
      setFull({ id: photo.id, url, blob })
    })
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo.id])

  // Fermer avec Échap, flèches pour naviguer ; la page derrière ne défile plus.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  })

  const saveCaption = (value: string) => {
    typed.current = null
    if (value.trim() !== photo.caption) store.setPhotoCaption(photo.id, value)
  }
  const src = full?.id === photo.id ? full.url : photo.thumb

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-black text-white" role="dialog" aria-label="Photo en grand">
      <div className="flex items-center gap-2 px-2 py-2">
        <button type="button" onClick={onClose} className="grid size-11 place-items-center rounded-full hover:bg-white/10" aria-label="Fermer">
          <Icon name="x" />
        </button>
        <span className="flex-1 text-sm font-semibold">
          {index + 1} / {photos.length}
        </span>
        {full?.id === photo.id && (
          <button type="button" onClick={() => downloadFile(full.blob, `photo-${refLabel}-${index + 1}.jpg`)} className="grid size-11 place-items-center rounded-full hover:bg-white/10" aria-label="Télécharger">
            <Icon name="download" />
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (!window.confirm('Supprimer cette photo ?')) return
            store.deletePhoto(photo.id)
            if (photos.length <= 1) onClose()
            else onIndex(index === photos.length - 1 ? index - 1 : index + 1)
          }}
          className="grid size-11 place-items-center rounded-full hover:bg-white/10"
          aria-label="Supprimer la photo"
        >
          <Icon name="trash" />
        </button>
      </div>

      <div className="relative min-h-0 flex-1">
        <ZoomableImage src={src} alt={photo.caption || 'Photo'} onSwipe={go} />
        {missing && (
          <p className="absolute inset-x-4 top-4 rounded-xl bg-black/70 p-3 text-center text-sm">
            Image en grand indisponible sans réseau sur cet appareil. Elle s'affichera dès le retour de la connexion.
          </p>
        )}
        {index > 0 && (
          <button type="button" onClick={() => go(-1)} className="absolute top-1/2 left-2 hidden size-11 -translate-y-1/2 place-items-center rounded-full bg-black/50 sm:grid" aria-label="Photo précédente">
            <Icon name="back" />
          </button>
        )}
        {index < photos.length - 1 && (
          <button type="button" onClick={() => go(1)} className="absolute top-1/2 right-2 hidden size-11 -translate-y-1/2 place-items-center rounded-full bg-black/50 sm:grid" aria-label="Photo suivante">
            <Icon name="chevron" />
          </button>
        )}
      </div>

      <div className="safe-bottom space-y-2 bg-zinc-950 px-3 pt-3 pb-3">
        <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto px-3">
          {PHOTO_CAPTIONS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                setCaption(c)
                saveCaption(c)
              }}
              className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold ${caption === c ? 'bg-white text-black' : 'bg-white/10 text-white'}`}
            >
              {c}
            </button>
          ))}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            saveCaption(caption)
            ;(document.activeElement as HTMLElement | null)?.blur()
          }}
        >
          <input
            value={caption}
            onChange={(e) => {
              setCaption(e.target.value)
              typed.current = { id: photo.id, value: e.target.value, original: photo.caption }
            }}
            onBlur={() => saveCaption(caption)}
            placeholder="Légende (facultatif)"
            maxLength={80}
            enterKeyHint="done"
            className="h-11 min-w-0 flex-1 rounded-xl border-0 bg-white/10 px-3 text-white placeholder:text-white/50 focus:ring-2 focus:ring-white focus:outline-none"
          />
        </form>
        <p className="text-xs text-white/50">Ajoutée le {formatDateTime(photo.createdAt)}</p>
      </div>
    </div>
  )
}
