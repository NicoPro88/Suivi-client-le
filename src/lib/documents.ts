import logoUrl from '../assets/logo.png'
import { DEMO_MODE } from '../config'
import { interventionUrl } from './calendarEvents'
import type { Client, Intervention, Pickup, Settings } from './types'

/**
 * Fiches PDF côté navigateur : génération (le module PDF n'est chargé qu'au premier usage),
 * ouverture pour impression et envoi par le menu « Partager » du téléphone.
 */

let logoPromise: Promise<Uint8Array | null> | null = null
function loadLogo(): Promise<Uint8Array | null> {
  logoPromise ??= fetch(logoUrl)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
    .then((b) => new Uint8Array(b))
    .catch(() => null)
  return logoPromise
}

export function appBase(): string {
  return `${window.location.origin}${window.location.pathname}`
}

export async function workshopPdf(i: Intervention, c: Client | undefined, settings: Settings): Promise<File> {
  const [{ buildWorkshopSheet, workshopFileName }, logo] = await Promise.all([import('./pdf'), loadLogo()])
  const doc = buildWorkshopSheet({ intervention: i, client: c, company: settings.company, priceVat: settings.priceVat, url: interventionUrl(i, appBase()) }, { logo })
  return new File([doc.output('blob')], workshopFileName(i, c), { type: 'application/pdf' })
}

export async function pickupPdf(i: Intervention, pickup: Pickup): Promise<File> {
  const [{ buildPickupSheet, pickupFileName }, logo] = await Promise.all([import('./pdf'), loadLogo()])
  const doc = buildPickupSheet({ intervention: i, pickup }, { logo })
  return new File([doc.output('blob')], pickupFileName(i, pickup), { type: 'application/pdf' })
}

export function canShareFile(file: File): boolean {
  try {
    return typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })
  } catch {
    return false
  }
}

/** Ouvre le menu « Partager » du téléphone avec le fichier. Renvoie false si l'utilisateur annule. */
export async function shareFile(file: File, text?: string): Promise<boolean> {
  try {
    await navigator.share({ files: [file], title: file.name, text })
    return true
  } catch (e) {
    if ((e as Error).name === 'AbortError') return false
    throw e
  }
}

export function downloadFile(file: Blob, name: string) {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/**
 * Ouvre le PDF pour le lire ou l'imprimer. Sur PC il s'ouvre dans un onglet ;
 * sur Android, Chrome ne lit pas les PDF : le fichier est téléchargé et s'ouvre
 * depuis la notification de téléchargement.
 */
export function openFile(file: File) {
  const android = /Android/i.test(navigator.userAgent)
  // La démo en ligne tourne dans une page protégée qui bloque les téléchargements : on tente l'onglet partout.
  if (!android || DEMO_MODE) {
    const url = URL.createObjectURL(file)
    const w = window.open(url, '_blank')
    if (w) {
      setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000)
      return
    }
    URL.revokeObjectURL(url)
  }
  downloadFile(file, file.name)
}
