import { describe, expect, it } from 'vitest'
import type { jsPDF } from 'jspdf'
import { defaultSettings, withDefaults } from '../defaults'
import { interventionsCsv } from '../csv'
import { buildPickupSheet, buildWorkshopSheet } from '../pdf'
import { parsePrice, priceInput, priceLabel, priceLogText, vatShort } from '../price'
import type { Client, Intervention, Pickup } from '../types'

const client: Client = {
  id: 'c1',
  firstName: 'Martine',
  lastName: 'Lefèvre',
  phones: [{ label: 'Mobile', number: '06 12 34 56 78' }],
  address: { label: '12 rue des Lilas 88000 Épinal' },
  createdAt: 0,
  updatedAt: 0,
}

const intervention = (over: Partial<Intervention> = {}): Intervention => ({
  id: 'i1',
  ref: '2026-0001',
  clientId: 'c1',
  type: "Réparation d'appareil",
  title: 'Lave-linge ne vidange plus',
  status: 'en-cours',
  appointment: null,
  log: [],
  reminders: [],
  createdAt: new Date(2026, 10, 1).getTime(),
  updatedAt: 0,
  ...over,
})

const company = { name: 'Optic Macadré', address: '1 rue Test', phone: '0612121212', email: '', siret: '' }

/** Tout le texte écrit dans le PDF (le symbole € y est codé 0x80, les espaces insécables 0xA0). */
const pdfContent = (doc: jsPDF) =>
  (doc as unknown as { internal: { pages: (string[] | null)[] } }).internal.pages
    .flat()
    .join('\n')
    .replace(/\x80/g, '€')
    .replace(/\xA0/g, ' ')

/** Remplace les espaces insécables de la mise en forme française par des espaces simples. */
const plain = (s: string) => s.replace(/[  ]/g, ' ')

describe('prix proposé : saisie', () => {
  it('comprend les façons courantes d’écrire un prix', () => {
    expect(parsePrice('120')).toBe(120)
    expect(parsePrice(' 85,50 ')).toBe(85.5)
    expect(parsePrice('85.5')).toBe(85.5)
    expect(parsePrice('1 200 €')).toBe(1200)
    expect(parsePrice('1 200,99 €')).toBe(1200.99)
    expect(parsePrice('1.200,50')).toBe(1200.5)
    expect(parsePrice('90 euros')).toBe(90)
    expect(parsePrice('0')).toBe(0)
  })

  it('laisse vide un champ vide et refuse ce qui n’est pas un prix', () => {
    expect(parsePrice('')).toBeNull()
    expect(parsePrice('   ')).toBeNull()
    expect(parsePrice('€')).toBeNull()
    for (const bad of ['abc', '-20', '12,345', '1.200', '10,5,2']) expect(parsePrice(bad)).toBeNaN()
  })

  it('remet le prix enregistré dans le champ', () => {
    expect(priceInput(120)).toBe('120')
    expect(priceInput(85.5)).toBe('85,50')
    expect(priceInput(null)).toBe('')
    expect(priceInput(undefined)).toBe('')
    expect(parsePrice(priceInput(1200.99))).toBe(1200.99)
  })
})

describe('prix proposé : affichage', () => {
  it('ajoute la mention de TVA choisie', () => {
    expect(plain(priceLabel(120, 'ttc'))).toBe('120,00 € TTC')
    expect(plain(priceLabel(1200.5, 'ht'))).toBe('1 200,50 € HT')
    expect(plain(priceLabel(80, 'none'))).toBe('80,00 € (TVA non applicable, art. 293 B du CGI)')
    expect(plain(priceLabel(80))).toBe('80,00 € TTC')
    expect(vatShort('ht')).toBe('€ HT')
  })

  it('note les changements dans le journal', () => {
    expect(priceLogText(undefined, null, 'ttc')).toBeNull()
    expect(priceLogText(120, 120, 'ttc')).toBeNull()
    expect(plain(priceLogText(undefined, 120, 'ttc')!)).toBe('Prix proposé : 120,00 € TTC')
    expect(plain(priceLogText(120, 150, 'ht')!)).toBe('Prix proposé : 150,00 € HT')
    expect(priceLogText(120, null, 'ttc')).toBe('Prix proposé retiré')
  })

  it('les anciens réglages passent en TTC', () => {
    expect(withDefaults({ signature: 'Nicolas' }).priceVat).toBe('ttc')
    expect(withDefaults({ priceVat: 'none' }).priceVat).toBe('none')
  })
})

describe('prix proposé : fiches PDF', () => {
  it('fiche atelier : le prix figure avec sa mention', () => {
    const t = pdfContent(buildWorkshopSheet({ intervention: intervention({ price: 149.9 }), client, company, priceVat: 'ttc', url: 'https://app.test/' }))
    expect(t).toContain('(Prix proposé au client)')
    expect(t).toContain('(149,90 € TTC)')
    const ht = pdfContent(buildWorkshopSheet({ intervention: intervention({ price: 1200 }), client, company, priceVat: 'ht', url: 'https://app.test/' }))
    expect(ht).toContain('(1 200,00 € HT)')
  })

  it('fiche atelier : rien sans prix', () => {
    const t = pdfContent(buildWorkshopSheet({ intervention: intervention(), client, company, url: 'https://app.test/' }))
    expect(t).not.toContain('Prix proposé')
  })

  const pickup = (over: Partial<Pickup> = {}): Pickup => ({
    at: new Date(2026, 10, 20, 14).getTime(),
    address: '12 rue des Lilas 88000 Épinal',
    device: { type: 'Lave-linge' },
    client: { name: 'Martine LEFÈVRE' },
    company,
    signerName: 'Martine LEFÈVRE',
    signature: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    signedAt: new Date(2026, 10, 20, 14).getTime(),
    ...over,
  })

  it('fiche d’enlèvement : le prix recopié à la signature est imprimé tel quel', () => {
    const t = pdfContent(buildPickupSheet({ intervention: intervention(), pickup: pickup({ price: priceLabel(95, 'ttc') }) }))
    expect(t).toContain('(Prix proposé)')
    expect(t).toContain('(95,00 € TTC)')
  })

  it('fiche d’enlèvement : rien sans prix (anciennes fiches comprises)', () => {
    const t = pdfContent(buildPickupSheet({ intervention: intervention(), pickup: pickup() }))
    expect(t).not.toContain('Prix proposé')
  })
})

describe('prix proposé : export Excel', () => {
  it('ajoute une colonne avec un nombre lisible par Excel', () => {
    const settings = { ...defaultSettings(), priceVat: 'ht' as const }
    const csv = interventionsCsv({ clients: [client], interventions: [intervention({ price: 1200.5 }), intervention({ id: 'i2', ref: '2026-0002' })], settings })
    const [head, first, second] = csv.replace('﻿', '').split('\r\n').map((l) => l.split(';'))
    const col = head.indexOf('Prix proposé (€ HT)')
    expect(col).toBeGreaterThan(0)
    expect(first[col]).toBe('1200,50')
    expect(second[col]).toBe('')
  })
})
