import { useCallback, useEffect, useImperativeHandle, useRef, type Ref } from 'react'

export interface SignaturePadHandle {
  clear(): void
  isEmpty(): boolean
  /** Signature recadrée, en PNG transparent (data URL). */
  toDataUrl(): string
}

type Point = { x: number; y: number }

const INK = '#111827'
const WIDTH = 2.6

/** Zone où le client signe avec le doigt (ou la souris sur PC). */
export function SignaturePad({ ref, onChange, height = 200 }: { ref?: Ref<SignaturePadHandle>; onChange?: (empty: boolean) => void; height?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const strokes = useRef<Point[][]>([])
  const drawing = useRef<Point[] | null>(null)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  const redraw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')!
    const dpr = window.devicePixelRatio || 1
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    for (const s of strokes.current) drawStroke(ctx, s, WIDTH)
  }, [])

  // Taille réelle de la zone (et écran haute définition).
  useEffect(() => {
    const canvas = canvasRef.current!
    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = window.devicePixelRatio || 1
      canvas.width = Math.round(rect.width * dpr)
      canvas.height = Math.round(rect.height * dpr)
      redraw()
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    return () => ro.disconnect()
  }, [redraw])

  useImperativeHandle(
    ref,
    () => ({
      clear() {
        strokes.current = []
        redraw()
        onChangeRef.current?.(true)
      },
      isEmpty: () => strokes.current.length === 0,
      toDataUrl: () => exportSignature(strokes.current),
    }),
    [redraw],
  )

  const pos = (e: React.PointerEvent | PointerEvent): Point => {
    const rect = canvasRef.current!.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  return (
    <canvas
      ref={canvasRef}
      className="block w-full cursor-crosshair touch-none rounded-xl bg-white ring-1 ring-zinc-300 select-none dark:ring-zinc-600"
      style={{ height }}
      aria-label="Zone de signature"
      onPointerDown={(e) => {
        e.preventDefault()
        canvasRef.current!.setPointerCapture(e.pointerId)
        drawing.current = [pos(e)]
        strokes.current.push(drawing.current)
        redraw()
      }}
      onPointerMove={(e) => {
        if (!drawing.current) return
        const events = 'getCoalescedEvents' in e.nativeEvent ? e.nativeEvent.getCoalescedEvents() : []
        for (const ev of events.length ? events : [e.nativeEvent]) drawing.current.push(pos(ev))
        redraw()
      }}
      onPointerUp={() => {
        if (!drawing.current) return
        drawing.current = null
        onChangeRef.current?.(strokes.current.length === 0)
      }}
      onPointerCancel={() => {
        drawing.current = null
      }}
    />
  )
}

function drawStroke(ctx: CanvasRenderingContext2D, pts: Point[], width: number) {
  ctx.strokeStyle = INK
  ctx.fillStyle = INK
  ctx.lineWidth = width
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (pts.length === 1) {
    ctx.beginPath()
    ctx.arc(pts[0].x, pts[0].y, width / 2, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  // Courbe lissée passant par les milieux des segments.
  ctx.beginPath()
  ctx.moveTo(pts[0].x, pts[0].y)
  for (let k = 1; k < pts.length - 1; k++) {
    const mx = (pts[k].x + pts[k + 1].x) / 2
    const my = (pts[k].y + pts[k + 1].y) / 2
    ctx.quadraticCurveTo(pts[k].x, pts[k].y, mx, my)
  }
  const last = pts[pts.length - 1]
  ctx.lineTo(last.x, last.y)
  ctx.stroke()
}

/** Recadre la signature sur son tracé et l'exporte (900 px de large au plus). */
function exportSignature(strokes: Point[][]): string {
  const all = strokes.flat()
  if (!all.length) return ''
  const pad = 8
  const minX = Math.min(...all.map((p) => p.x)) - pad
  const minY = Math.min(...all.map((p) => p.y)) - pad
  const w = Math.max(...all.map((p) => p.x)) + pad - minX
  const h = Math.max(...all.map((p) => p.y)) + pad - minY
  const scale = Math.min(3, 900 / w)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w * scale))
  canvas.height = Math.max(1, Math.round(h * scale))
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(scale, 0, 0, scale, -minX * scale, -minY * scale)
  for (const s of strokes) drawStroke(ctx, s, WIDTH)
  return canvas.toDataURL('image/png')
}
