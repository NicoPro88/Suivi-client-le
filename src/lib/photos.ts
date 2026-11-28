/**
 * Préparation des photos avant enregistrement : l'image est réduite et compressée en JPEG
 * (assez fine pour relire une plaque signalétique), avec une petite vignette pour la grille.
 * Une image en grand doit tenir dans un document Firestore (1 Mio au maximum).
 */

export const MAX_PHOTO_BYTES = 900_000
const FULL_SIDE = 1920
const THUMB_SIDE = 360

export interface PreparedPhoto {
  full: Blob
  thumb: string
  width: number
  height: number
}

type Source = ImageBitmap | HTMLImageElement

async function loadImage(file: Blob): Promise<Source> {
  if (typeof createImageBitmap === 'function') {
    try {
      // Tient compte de l'orientation enregistrée par l'appareil photo.
      return await createImageBitmap(file, { imageOrientation: 'from-image' })
    } catch {
      /* format que createImageBitmap ne lit pas : on tente avec une balise image */
    }
  }
  const url = URL.createObjectURL(file)
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error("Format d'image non pris en charge"))
      img.src = url
    })
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

function sizeOf(src: Source) {
  return src instanceof HTMLImageElement ? { w: src.naturalWidth, h: src.naturalHeight } : { w: src.width, h: src.height }
}

function draw(src: Source, maxSide: number): HTMLCanvasElement {
  const { w, h } = sizeOf(src)
  const ratio = Math.min(1, maxSide / Math.max(w, h))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w * ratio))
  canvas.height = Math.max(1, Math.round(h * ratio))
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff' // fond blanc pour les PNG transparents
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height)
  return canvas
}

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Compression impossible'))), 'image/jpeg', quality),
  )
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as string)
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })
}

export async function preparePhoto(file: Blob): Promise<PreparedPhoto> {
  const src = await loadImage(file)
  let side = FULL_SIDE
  let quality = 0.82
  let canvas = draw(src, side)
  let full = await toBlob(canvas, quality)
  // Trop lourde (photo très détaillée) : on baisse la qualité, puis la taille.
  while (full.size > MAX_PHOTO_BYTES && side > 800) {
    if (quality > 0.62) quality -= 0.1
    else {
      side = Math.round(side * 0.8)
      canvas = draw(src, side)
    }
    full = await toBlob(canvas, quality)
  }
  const thumb = await blobToDataUrl(await toBlob(draw(src, THUMB_SIDE), 0.7))
  if ('close' in src) src.close()
  return { full, thumb, width: canvas.width, height: canvas.height }
}

export function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} Ko`
  return `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`
}
