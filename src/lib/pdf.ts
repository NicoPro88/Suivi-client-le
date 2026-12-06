import { jsPDF } from 'jspdf'
import qrcode from 'qrcode-generator'
import { APP_NAME } from '../config'
import { PICKUP_MENTION } from './defaults'
import { pdfDate, pdfDateTime } from './pdfDates'
import { priceLabel } from './price'
import { formatPhone, fullName } from './text'
import type { Client, CompanyInfo, Device, Intervention, Pickup, PriceVat } from './types'

/**
 * Fiches PDF (A4) : fiche atelier pour le bac de pièces et fiche d'enlèvement signée.
 * Ce module ne dépend pas du navigateur : il est testé directement.
 */

const PAGE_W = 210
const PAGE_H = 297
const M = 15 // marge
const CONTENT_W = PAGE_W - 2 * M
const GRAY = 110
const LIGHT = 200


/** Les polices standard des PDF ne connaissent pas certains caractères : on les remplace. */
export function pdfText(s: string | null | undefined): string {
  return (s ?? '')
    .replace(/[   ]/g, ' ')
    .replace(/[‐‑]/g, '-')
    .replace(/…/g, '...')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFFŒœŠšŸŽžƒˆ˜–—‘’‚“”„†‡•‰‹›€™]/gu, '')
}

export interface PdfAssets {
  /** Logo PNG de l'entreprise (facultatif). */
  logo?: Uint8Array | null
}

class Sheet {
  doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  y = M

  font(size: number, style: 'normal' | 'bold' | 'italic' = 'normal', gray = 0) {
    this.doc.setFont('helvetica', style)
    this.doc.setFontSize(size)
    this.doc.setTextColor(gray)
  }

  text(s: string, x: number, y: number, opts?: { align?: 'left' | 'right' | 'center'; maxWidth?: number }) {
    this.doc.text(pdfText(s), x, y, opts?.align ? { align: opts.align } : undefined)
  }

  /** Texte coupé à la largeur donnée ; renvoie la hauteur utilisée. */
  wrapped(s: string, x: number, y: number, width: number, lineH: number, maxLines = 99): number {
    let lines = this.doc.splitTextToSize(pdfText(s), width) as string[]
    if (lines.length > maxLines) lines = [...lines.slice(0, maxLines - 1), `${lines[maxLines - 1].slice(0, -3)}...`]
    lines.forEach((l, idx) => this.doc.text(l, x, y + idx * lineH))
    return lines.length * lineH
  }

  sectionTitle(label: string, x: number, y: number, width: number) {
    this.font(9.5, 'bold', GRAY)
    this.text(label.toUpperCase(), x, y)
    this.doc.setDrawColor(LIGHT)
    this.doc.setLineWidth(0.3)
    this.doc.line(x, y + 1.8, x + width, y + 1.8)
  }

  /** Ligne « Libellé : valeur » ; renvoie la hauteur utilisée. */
  field(label: string, value: string, x: number, y: number, width: number, opts: { size?: number; bold?: boolean; maxLines?: number } = {}): number {
    const size = opts.size ?? 11
    this.font(8, 'normal', GRAY)
    this.text(label, x, y)
    this.font(size, opts.bold ? 'bold' : 'normal')
    const lineH = size * 0.42
    const firstBaseline = 1.2 + size * 0.3528 * 0.85
    const h = this.wrapped(value || '–', x, y + firstBaseline + 1, width, lineH, opts.maxLines)
    return firstBaseline + 1 + h - lineH + 5.5
  }

  header(company: CompanyInfo, assets: PdfAssets) {
    const top = M - 3
    let logoW = 0
    if (assets.logo) {
      try {
        const p = this.doc.getImageProperties(assets.logo)
        const h = 17
        logoW = (h * p.width) / p.height
        this.doc.addImage(assets.logo, 'PNG', M, top, logoW, h)
      } catch {
        logoW = 0
      }
    }
    const lines = [
      company.address,
      [company.phone && formatPhone(company.phone), company.email].filter(Boolean).join(' · '),
      company.siret && `SIRET ${company.siret}`,
    ].filter(Boolean) as string[]
    let y = top + 4
    if (company.name) {
      this.font(12, 'bold')
      this.text(company.name, PAGE_W - M, y, { align: 'right' })
      y += 5
    } else if (!logoW) {
      this.font(12, 'bold')
      this.text(APP_NAME, PAGE_W - M, y, { align: 'right' })
      y += 5
    }
    this.font(9, 'normal', 60)
    for (const l of lines) {
      const parts = this.doc.splitTextToSize(pdfText(l), CONTENT_W - logoW - 8) as string[]
      for (const p of parts) {
        this.doc.text(p, PAGE_W - M, y, { align: 'right' })
        y += 4
      }
    }
    this.y = Math.max(top + 21, y + 1)
    this.doc.setDrawColor(0)
    this.doc.setLineWidth(0.5)
    this.doc.line(M, this.y, PAGE_W - M, this.y)
    this.y += 7
  }

  qr(url: string, x: number, y: number, size: number) {
    const qr = qrcode(0, 'M')
    qr.addData(url)
    qr.make()
    const n = qr.getModuleCount()
    const cell = size / n
    this.doc.setFillColor('#000000')
    for (let r = 0; r < n; r++) {
      let c = 0
      while (c < n) {
        if (!qr.isDark(r, c)) {
          c++
          continue
        }
        const startC = c
        while (c < n && qr.isDark(r, c)) c++
        // Léger débord pour éviter les fines lignes blanches entre les modules.
        this.doc.rect(x + startC * cell, y + r * cell, (c - startC) * cell + 0.02, cell + 0.02, 'F')
      }
    }
  }

  footer(left: string, right: string) {
    this.font(7.5, 'normal', GRAY)
    this.text(left, M, PAGE_H - 7)
    this.text(right, PAGE_W - M, PAGE_H - 7, { align: 'right' })
  }
}

function deviceRows(d: Device | null | undefined, unknownSerial = 'Non renseigné'): [string, string][] {
  return [
    ['Type', d?.type?.trim() || 'Non renseigné'],
    ['Marque', d?.brand?.trim() || 'Non renseignée'],
    ['Modèle', d?.model?.trim() || 'Non renseigné'],
    ['N° de série', d?.serial?.trim() || unknownSerial],
  ]
}

export interface WorkshopSheetInput {
  intervention: Intervention
  client?: Client | null
  company: CompanyInfo
  /** Mention de TVA à côté du prix proposé (TTC par défaut). */
  priceVat?: PriceVat
  /** Adresse qui ouvre le dossier dans l'appli (QR code). */
  url: string
  now?: number
}

/** Fiche atelier : à imprimer et fixer sur le bac de pièces de l'appareil. */
export function buildWorkshopSheet(input: WorkshopSheetInput, assets: PdfAssets = {}): jsPDF {
  const { intervention: i, client: c, company } = input
  const now = input.now ?? Date.now()
  const s = new Sheet()
  const doc = s.doc
  doc.setProperties({ title: `Fiche atelier ${i.ref}`, subject: c ? fullName(c) : i.title, creator: APP_NAME })
  s.header(company, assets)

  s.font(10, 'bold', GRAY)
  s.text('FICHE ATELIER', M, s.y)
  s.font(9, 'normal', GRAY)
  s.text(`Imprimée le ${pdfDateTime(now)}`, PAGE_W - M, s.y, { align: 'right' })
  s.y += 4

  // Cadre du numéro de dossier, lisible de loin sur le bac.
  const boxY = s.y
  const boxH = 50
  doc.setDrawColor(0)
  doc.setLineWidth(1.2)
  doc.roundedRect(M, boxY, CONTENT_W, boxH, 3, 3)
  s.font(12, 'bold', GRAY)
  s.text('DOSSIER N°', M + 6, boxY + 10)
  s.font(64, 'bold')
  s.text(i.ref, M + 5, boxY + 33)
  s.font(15, 'bold')
  const name = c ? fullName(c) : 'Client inconnu'
  s.text((doc.splitTextToSize(pdfText(name), CONTENT_W - 60) as string[])[0], M + 6, boxY + 44)
  const qrSize = 36
  s.qr(input.url, PAGE_W - M - qrSize - 5, boxY + 4, qrSize)
  s.font(6.5, 'normal', GRAY)
  s.text('Scanner pour ouvrir le dossier', PAGE_W - M - 5 - qrSize / 2, boxY + qrSize + 7.5, { align: 'center' })
  s.y = boxY + boxH + 10

  // Client (gauche) et appareil (droite).
  const colW = (CONTENT_W - 10) / 2
  const leftX = M
  const rightX = M + colW + 10
  const top = s.y
  s.sectionTitle('Client', leftX, top, colW)
  s.sectionTitle('Appareil', rightX, top, colW)
  let ly = top + 8
  if (c) {
    s.font(12, 'bold')
    ly += s.wrapped(name, leftX, ly, colW, 5)
    s.font(10.5)
    if (c.company?.trim()) ly += s.wrapped(c.company, leftX, ly, colW, 4.6)
    for (const p of c.phones ?? []) if (p.number) ly += s.wrapped(`${p.label || 'Tél.'} : ${formatPhone(p.number)}`, leftX, ly, colW, 4.6)
    if (c.email) ly += s.wrapped(c.email, leftX, ly, colW, 4.6)
    if (c.address?.label) ly += s.wrapped(c.address.label, leftX, ly, colW, 4.6, 3)
    if (c.notes?.trim()) {
      s.font(9.5, 'italic', 60)
      ly += 1 + s.wrapped(`Notes : ${c.notes.trim()}`, leftX, ly + 1, colW, 4.2, 4)
    }
  } else {
    s.font(10.5)
    ly += s.wrapped('Fiche client introuvable', leftX, ly, colW, 4.6)
  }
  let ry = top + 7
  for (const [label, value] of deviceRows(i.device)) {
    ry += s.field(label, value, rightX, ry, colW, { size: label === 'N° de série' || label === 'Modèle' ? 13 : 11.5, bold: true, maxLines: 2 })
  }
  s.y = Math.max(ly, ry) + 5

  // Intervention.
  s.sectionTitle('Intervention', M, s.y, CONTENT_W)
  s.y += 7
  const dates: [string, string][] = [['Ouverture du dossier', pdfDate(i.createdAt)]]
  if (i.appointment) dates.push(['Rendez-vous', pdfDateTime(i.appointment.start)])
  if (i.receivedAt) dates.push(["Reçu à l'atelier", pdfDate(i.receivedAt)])
  if (i.pickup) dates.push(['Enlevé chez le client', pdfDate(i.pickup.at)])
  const dateW = CONTENT_W / Math.max(3, dates.length)
  let maxH = 0
  dates.forEach(([label, value], idx) => {
    maxH = Math.max(maxH, s.field(label, value, M + idx * dateW, s.y, dateW - 4, { size: 10.5, bold: true }))
  })
  s.y += maxH
  s.y += s.field('Type', i.type, M, s.y, CONTENT_W, { size: 11 })
  s.y += s.field('Motif', i.title, M, s.y, CONTENT_W, { size: 12, bold: true, maxLines: 2 })
  if (i.description?.trim()) s.y += s.field('Détails', i.description.trim(), M, s.y, CONTENT_W, { size: 10.5, maxLines: 6 })
  if (i.price != null) s.y += s.field('Prix proposé au client', priceLabel(i.price, input.priceVat), M, s.y, CONTENT_W, { size: 13, bold: true })

  // Notes atelier : lignes pour écrire à la main.
  const bandY = PAGE_H - 30
  if (bandY - s.y > 25) {
    s.y += 3
    s.sectionTitle('Notes atelier', M, s.y, CONTENT_W)
    doc.setDrawColor(LIGHT)
    doc.setLineWidth(0.2)
    for (let ly2 = s.y + 10; ly2 < bandY - 4; ly2 += 8) doc.line(M, ly2, PAGE_W - M, ly2)
  }

  // Bandeau du bas : le numéro de dossier encore, si le haut de la feuille est caché dans le bac.
  doc.setFillColor('#000000')
  doc.rect(M, bandY, CONTENT_W, 16, 'F')
  s.font(26, 'bold', 255)
  s.text(i.ref, M + 4, bandY + 11)
  s.font(12, 'bold', 255)
  s.text((doc.splitTextToSize(pdfText(name), CONTENT_W - 75) as string[])[0], PAGE_W - M - 4, bandY + 10, { align: 'right' })
  s.footer(`${APP_NAME} · fiche atelier`, `Dossier ${i.ref}`)
  return doc
}

export interface PickupSheetInput {
  intervention: Pick<Intervention, 'ref' | 'type' | 'title'>
  pickup: Pickup
}

/** Fiche d'enlèvement signée : justificatif de prise en charge remis au client. */
export function buildPickupSheet({ intervention: i, pickup: p }: PickupSheetInput, assets: PdfAssets = {}): jsPDF {
  const s = new Sheet()
  const doc = s.doc
  doc.setProperties({ title: `Fiche d'enlèvement ${i.ref}`, subject: p.client.name, creator: APP_NAME })
  s.header(p.company, assets)

  // Titre et numéro de dossier.
  const titleY = s.y
  s.font(19, 'bold')
  s.text("FICHE D'ENLÈVEMENT", M, titleY + 5)
  s.font(10, 'normal', GRAY)
  s.text("Justificatif de prise en charge d'un appareil", M, titleY + 11)
  const boxW = 56
  doc.setDrawColor(0)
  doc.setLineWidth(0.8)
  doc.roundedRect(PAGE_W - M - boxW, titleY - 3, boxW, 18, 2, 2)
  s.font(8, 'bold', GRAY)
  s.text('DOSSIER N°', PAGE_W - M - boxW / 2, titleY + 2.5, { align: 'center' })
  s.font(20, 'bold')
  s.text(i.ref, PAGE_W - M - boxW / 2, titleY + 11.5, { align: 'center' })
  s.y = titleY + 24

  // Prise en charge.
  s.sectionTitle('Prise en charge', M, s.y, CONTENT_W)
  s.y += 7
  const half = (CONTENT_W - 8) / 2
  const h1 = s.field('Client', p.client.name, M, s.y, half, { size: 12, bold: true })
  const h2 = s.field('Date de prise en charge', pdfDateTime(p.at), M + half + 8, s.y, half, { size: 12, bold: true })
  s.y += Math.max(h1, h2)
  const contact = [p.client.phone && formatPhone(p.client.phone), p.client.email].filter(Boolean).join(' · ')
  if (contact) s.y += s.field('Contact', contact, M, s.y, CONTENT_W, { size: 10.5 })
  s.y += s.field("Adresse d'enlèvement", p.address || '–', M, s.y, CONTENT_W, { size: 11, maxLines: 3 })
  s.y += s.field('Intervention', `${i.type} – ${i.title}`, M, s.y, CONTENT_W, { size: 10.5, maxLines: 2 })
  if (p.price?.trim()) s.y += s.field('Prix proposé', p.price.trim(), M, s.y, CONTENT_W, { size: 12, bold: true })
  s.y += 3

  // Appareil.
  s.sectionTitle('Appareil emporté', M, s.y, CONTENT_W)
  s.y += 7
  const rows = deviceRows(p.device, 'Non connu')
  const quarter = (CONTENT_W - 3 * 5) / 4
  let rowH = 0
  rows.forEach(([label, value], idx) => {
    rowH = Math.max(rowH, s.field(label, value, M + idx * (quarter + 5), s.y, quarter, { size: 11, bold: true, maxLines: 3 }))
  })
  s.y += rowH
  s.y += s.field('État apparent', p.condition?.trim() || 'Non précisé', M, s.y, CONTENT_W, { size: 10.5, maxLines: 5 })
  s.y += s.field('Accessoires emportés', p.accessories?.trim() || 'Aucun', M, s.y, CONTENT_W, { size: 10.5, maxLines: 4 })

  if (p.terms?.trim()) {
    s.y += 2
    s.font(8.5, 'normal', 70)
    s.y += s.wrapped(p.terms.trim(), M, s.y + 3, CONTENT_W, 3.7, 10) + 3
  }

  // Signature, en bas de page.
  const sigH = 62
  let sigY = Math.max(s.y + 6, PAGE_H - 22 - sigH)
  if (sigY + sigH > PAGE_H - 14) {
    doc.addPage()
    sigY = M
  }
  doc.setDrawColor(0)
  doc.setLineWidth(0.6)
  doc.roundedRect(M, sigY, CONTENT_W, sigH, 2, 2)
  s.font(11.5, 'bold')
  s.text(PICKUP_MENTION, M + 5, sigY + 8)
  s.font(8.5, 'normal', GRAY)
  s.text('Signature du client', M + 5, sigY + 15)
  const sigBoxW = 110
  const sigBoxH = sigH - 22
  try {
    const props = doc.getImageProperties(p.signature)
    const ratio = Math.min(sigBoxW / props.width, sigBoxH / props.height)
    const w = props.width * ratio
    const h = props.height * ratio
    doc.addImage(p.signature, 'PNG', M + 5, sigY + 17 + (sigBoxH - h) / 2, w, h)
  } catch {
    s.font(10, 'italic', GRAY)
    s.text('(signature illisible)', M + 5, sigY + 30)
  }
  doc.setDrawColor(LIGHT)
  doc.setLineWidth(0.3)
  doc.line(M + 5, sigY + sigH - 4, M + 5 + sigBoxW, sigY + sigH - 4)
  const infoX = M + sigBoxW + 12
  const infoW = CONTENT_W - sigBoxW - 17
  let iy = sigY + 22
  iy += s.field('Nom du signataire', p.signerName, infoX, iy, infoW, { size: 11, bold: true, maxLines: 2 })
  s.field('Signé le', pdfDateTime(p.signedAt), infoX, iy, infoW, { size: 10.5 })

  s.footer(`Exemplaire client · Dossier ${i.ref}`, `Document établi avec ${APP_NAME}`)
  return doc
}

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

export function workshopFileName(i: Intervention, c?: Client | null) {
  return `fiche-atelier-${i.ref}${c?.lastName ? `-${slug(c.lastName)}` : ''}.pdf`
}

export function pickupFileName(i: Pick<Intervention, 'ref'>, p: Pickup) {
  return `fiche-enlevement-${i.ref}-${slug(p.client.name) || 'client'}.pdf`
}
