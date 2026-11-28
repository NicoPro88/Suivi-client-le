import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'

type T = { s: number; x: number; y: number }
type P = { x: number; y: number }

const MAX = 6

/**
 * Image qu'on agrandit en pinçant avec deux doigts, en tapant deux fois,
 * à la molette ou avec les boutons + et − (PC). Un doigt déplace l'image agrandie ;
 * sans zoom, un glissement à gauche ou à droite passe à la photo suivante.
 */
export function ZoomableImage({ src, alt, onSwipe }: { src: string; alt: string; onSwipe?: (dir: 1 | -1) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [t, setT] = useState<T>({ s: 1, x: 0, y: 0 })
  const tRef = useRef(t)
  tRef.current = t
  const pointers = useRef(new Map<number, P>())
  const gesture = useRef<{ kind: 'pan' | 'pinch'; t: T; p: P; dist: number; at: number; moved: boolean } | null>(null)
  const lastTap = useRef<{ at: number; p: P } | null>(null)

  useEffect(() => setT({ s: 1, x: 0, y: 0 }), [src])

  const size = () => {
    const r = box.current!.getBoundingClientRect()
    return { w: r.width, h: r.height, left: r.left, top: r.top }
  }
  const clamp = (n: T): T => {
    const { w, h } = size()
    const s = Math.min(MAX, Math.max(1, n.s))
    return { s, x: Math.min(0, Math.max(w - w * s, n.x)), y: Math.min(0, Math.max(h - h * s, n.y)) }
  }
  /** Zoom autour d'un point de l'écran (le point reste sous le doigt). */
  const zoomAt = (from: T, s: number, f: P): T => {
    const cx = (f.x - from.x) / from.s
    const cy = (f.y - from.y) / from.s
    return clamp({ s, x: f.x - cx * s, y: f.y - cy * s })
  }
  const local = (e: { clientX: number; clientY: number }): P => {
    const { left, top } = size()
    return { x: e.clientX - left, y: e.clientY - top }
  }
  const two = () => {
    const [a, b] = [...pointers.current.values()]
    return { mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, dist: Math.hypot(a.x - b.x, a.y - b.y) || 1 }
  }

  // Molette (PC) : écouteur non passif pour empêcher le défilement de la page.
  useEffect(() => {
    const el = box.current!
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const cur = tRef.current
      setT(zoomAt(cur, cur.s * Math.exp(-e.deltaY * 0.0025), local(e)))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const button = (factor: number) => {
    const { w, h } = size()
    setT(zoomAt(t, factor === 0 ? 1 : t.s * factor, { x: w / 2, y: h / 2 }))
  }

  return (
    <div className="relative h-full w-full">
      <div
        ref={box}
        className="h-full w-full touch-none overflow-hidden select-none"
        onPointerDown={(e) => {
          box.current!.setPointerCapture(e.pointerId)
          const p = local(e)
          pointers.current.set(e.pointerId, p)
          if (pointers.current.size === 2) {
            gesture.current = { kind: 'pinch', t, p: two().mid, dist: two().dist, at: Date.now(), moved: true }
          } else if (pointers.current.size === 1) {
            gesture.current = { kind: 'pan', t, p, dist: 0, at: Date.now(), moved: false }
          }
        }}
        onPointerMove={(e) => {
          if (!pointers.current.has(e.pointerId)) return
          const p = local(e)
          pointers.current.set(e.pointerId, p)
          const g = gesture.current
          if (!g) return
          if (g.kind === 'pinch' && pointers.current.size >= 2) {
            const { mid, dist } = two()
            const s = Math.min(MAX, Math.max(1, (g.t.s * dist) / g.dist))
            const cx = (g.p.x - g.t.x) / g.t.s
            const cy = (g.p.y - g.t.y) / g.t.s
            setT(clamp({ s, x: mid.x - cx * s, y: mid.y - cy * s }))
          } else if (g.kind === 'pan') {
            const dx = p.x - g.p.x
            const dy = p.y - g.p.y
            if (Math.hypot(dx, dy) > 8) g.moved = true
            if (g.t.s > 1) setT(clamp({ s: g.t.s, x: g.t.x + dx, y: g.t.y + dy }))
          }
        }}
        onPointerUp={(e) => {
          const p = local(e)
          pointers.current.delete(e.pointerId)
          const g = gesture.current
          if (pointers.current.size === 1 && g?.kind === 'pinch') {
            // Un doigt reste posé : il reprend le déplacement.
            const rest = [...pointers.current.values()][0]
            gesture.current = { kind: 'pan', t: tRef.current, p: rest, dist: 0, at: Date.now(), moved: true }
            return
          }
          gesture.current = null
          if (!g || g.kind !== 'pan') return
          const dx = p.x - g.p.x
          const dy = p.y - g.p.y
          if (!g.moved && Date.now() - g.at < 300) {
            // Double tape : zoom ×2,5 à cet endroit, ou retour à la taille normale.
            if (lastTap.current && Date.now() - lastTap.current.at < 320 && Math.hypot(p.x - lastTap.current.p.x, p.y - lastTap.current.p.y) < 30) {
              setT(tRef.current.s > 1 ? { s: 1, x: 0, y: 0 } : zoomAt(tRef.current, 2.5, p))
              lastTap.current = null
            } else lastTap.current = { at: Date.now(), p }
            return
          }
          if (g.t.s === 1 && onSwipe && Math.abs(dx) > 60 && Math.abs(dy) < 80) onSwipe(dx < 0 ? 1 : -1)
        }}
        onPointerCancel={(e) => {
          pointers.current.delete(e.pointerId)
          gesture.current = null
        }}
      >
        <img
          src={src}
          alt={alt}
          draggable={false}
          className="h-full w-full object-contain"
          style={{ transform: `translate(${t.x}px, ${t.y}px) scale(${t.s})`, transformOrigin: '0 0' }}
        />
      </div>
      <div className="absolute right-3 bottom-3 flex gap-2">
        {t.s > 1 && (
          <button type="button" onClick={() => button(0)} className="h-10 rounded-full bg-black/60 px-3 text-sm font-semibold text-white">
            Taille normale
          </button>
        )}
        <button type="button" onClick={() => button(1 / 1.6)} disabled={t.s <= 1} className="grid size-10 place-items-center rounded-full bg-black/60 text-white disabled:opacity-40" aria-label="Réduire">
          <Icon name="zoomOut" />
        </button>
        <button type="button" onClick={() => button(1.6)} disabled={t.s >= MAX} className="grid size-10 place-items-center rounded-full bg-black/60 text-white disabled:opacity-40" aria-label="Agrandir">
          <Icon name="zoomIn" />
        </button>
      </div>
    </div>
  )
}
