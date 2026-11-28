import { describe, expect, it } from 'vitest'
import type { jsPDF } from 'jspdf'
import { addMonths, deadlineEventsNeedSync, trackingInfo, validateThresholds, wantedDeadlineEvents } from '../tracking'
import { defaultSettings, defaultTracking, PICKUP_MENTION, withDefaults } from '../defaults'
import { buildPickupSheet, buildWorkshopSheet, pdfText } from '../pdf'
import { createSearchIndex } from '../search'
import { buildDeadlineEvent } from '../calendarEvents'
import { nextFirstVisit } from '../../data/store'
import type { Client, Intervention, Pickup } from '../types'

const day = (y: number, m: number, d: number, h = 10) => new Date(y, m - 1, d, h).getTime()

const client: Client = {
  id: 'c1',
  firstName: 'Martine',
  lastName: 'Lefèvre',
  phones: [{ label: 'Mobile', number: '06 12 34 56 78' }],
  email: 'martine@example.fr',
  address: { label: '12 rue des Lilas 88000 Épinal' },
  notes: 'Code portail 1234',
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
  createdAt: day(2026, 11, 1),
  updatedAt: 0,
  ...over,
})

const settings = defaultSettings()

/** Tout le texte écrit dans le PDF. */
const pdfContent = (doc: jsPDF) => (doc as unknown as { internal: { pages: (string[] | null)[] } }).internal.pages.flat().join('\n')

describe('délais : calcul des dates', () => {
  it('compte un mois de date à date, jusqu’au dernier jour du mois suivant', () => {
    expect(new Date(addMonths(day(2026, 1, 31), 1)).getDate()).toBe(28)
    expect(new Date(addMonths(day(2028, 1, 31), 1)).getDate()).toBe(29)
    expect(new Date(addMonths(day(2026, 3, 31), 1)).getMonth()).toBe(3) // avril
    expect(new Date(addMonths(day(2026, 3, 31), 1)).getDate()).toBe(30)
    expect(new Date(addMonths(day(2026, 11, 15), 1)).getDate()).toBe(15)
  })

  it('vérifie l’ordre des seuils', () => {
    expect(validateThresholds(defaultTracking())).toBeNull()
    const t = defaultTracking()
    expect(validateThresholds({ ...t, urgent: { ...t.urgent, value: 4 } })).toMatch(/avant l'urgence absolue/)
    expect(validateThresholds({ ...t, reminder: { ...t.reminder, value: 3 } })).toMatch(/avant l'urgence/)
    expect(validateThresholds({ ...t, reminder: { ...t.reminder, value: 0 } })).toMatch(/au moins 1/)
    // 4 semaines et 1 mois tombent le même jour en février : refusé.
    expect(validateThresholds({ ...t, urgent: { value: 4, unit: 'weeks', notify: true } })).not.toBeNull()
    expect(validateThresholds({ ...t, urgent: { value: 20, unit: 'days', notify: true }, critical: { value: 2, unit: 'months', notify: true } })).toBeNull()
  })
})

describe('délais : niveau d’urgence', () => {
  it('part du premier RDV chez le client', () => {
    const i = intervention({ appointment: { start: day(2026, 11, 2, 14), durationMin: 60 } })
    expect(trackingInfo(i, settings, day(2026, 11, 8)).level).toBe('none')
    expect(trackingInfo(i, settings, day(2026, 11, 9, 0)).level).toBe('reminder')
    expect(trackingInfo(i, settings, day(2026, 11, 16)).level).toBe('urgent')
    const info = trackingInfo(i, settings, day(2026, 12, 2))
    expect(info.level).toBe('critical')
    expect(info.elapsedDays).toBe(30)
    expect(info.start?.source).toBe('visit')
  })

  it('prend la réception à l’atelier si elle est plus ancienne', () => {
    const i = intervention({ receivedAt: day(2026, 11, 3), appointment: { start: day(2026, 11, 20), durationMin: 60 } })
    const info = trackingInfo(i, settings, day(2026, 11, 18))
    expect(info.start?.source).toBe('reception')
    expect(info.level).toBe('urgent')
  })

  it('ne démarre pas avant le RDV, puis garde le premier RDV même s’il est déplacé', () => {
    const future = intervention({ appointment: { start: day(2026, 12, 10), durationMin: 60 } })
    const info = trackingInfo(future, settings, day(2026, 12, 1))
    expect(info.running).toBe(false)
    expect(info.level).toBe('none')
    const first = day(2026, 11, 3)
    expect(nextFirstVisit(intervention({ appointment: { start: first, durationMin: 60 } }), day(2026, 12, 15), day(2026, 11, 10))).toBe(first)
    // RDV pas encore passé : il suit le nouveau créneau.
    expect(nextFirstVisit(intervention({ appointment: { start: day(2026, 12, 1), durationMin: 60 } }), day(2026, 12, 3), day(2026, 11, 10))).toBe(day(2026, 12, 3))
  })

  it('s’arrête aux statuts choisis, Facturé par défaut', () => {
    const i = intervention({ status: 'facture', receivedAt: day(2026, 10, 1) })
    const info = trackingInfo(i, settings, day(2026, 12, 1))
    expect(info.stopped).toBe(true)
    expect(info.level).toBe('none')
    expect(wantedDeadlineEvents(i, settings, day(2026, 10, 2))).toEqual([])
  })

  it('peut démarrer à la création du dossier', () => {
    const s = { ...settings, tracking: { ...settings.tracking, start: 'creation' as const } }
    expect(trackingInfo(intervention(), s, day(2026, 11, 9)).level).toBe('reminder')
    expect(trackingInfo(intervention(), settings, day(2026, 11, 9)).start).toBeNull()
  })
})

describe('délais : notifications dans l’agenda', () => {
  const i = intervention({ receivedAt: day(2026, 11, 2, 15) })

  it('prévoit une notification à 9 h pour chaque seuil à venir', () => {
    const wanted = wantedDeadlineEvents(i, settings, day(2026, 11, 2, 16))
    expect(wanted.map((w) => [w.key, new Date(w.at).getDate(), new Date(w.at).getHours()])).toEqual([
      ['reminder', 9, 9],
      ['urgent', 16, 9],
      ['critical', 2, 9],
    ])
    expect(wantedDeadlineEvents(i, settings, day(2026, 11, 10)).map((w) => w.key)).toEqual(['urgent', 'critical'])
  })

  it('repère les notifications à créer, déplacer ou retirer', () => {
    const now = day(2026, 11, 2, 16)
    expect(deadlineEventsNeedSync(i, settings, now)).toBe(true)
    const synced = { ...i, deadlineEvents: Object.fromEntries(wantedDeadlineEvents(i, settings, now).map((w) => [w.key, { id: `ev-${w.key}`, at: w.at }])) }
    expect(deadlineEventsNeedSync(synced, settings, now)).toBe(false)
    expect(deadlineEventsNeedSync({ ...synced, receivedAt: day(2026, 11, 4) }, settings, now)).toBe(true)
    expect(deadlineEventsNeedSync({ ...synced, status: 'facture' }, settings, now)).toBe(true)
  })

  it('met le lien du dossier dans la notification', () => {
    const ev = buildDeadlineEvent('urgent', day(2026, 11, 16, 9), i, client, settings, 'https://app.test/')
    expect(ev.summary).toContain('Urgence')
    expect(ev.summary).toContain('2026-0001')
    expect(ev.description).toContain('https://app.test/#/interventions/i1')
    expect(ev.reminders.overrides[0].minutes).toBe(0)
  })
})

describe('réglages', () => {
  it('complète les anciens réglages avec le suivi et l’entreprise', () => {
    const s = withDefaults({ statuses: settings.statuses, tracking: { stopStatuses: ['termine'] } as never })
    expect(s.tracking.stopStatuses).toEqual(['termine'])
    expect(s.tracking.reminder).toEqual({ value: 1, unit: 'weeks', notify: true })
    expect(s.company.name).toBe('')
    expect(withDefaults(undefined).tracking.stopStatuses).toContain('facture')
  })
})

describe('recherche par appareil', () => {
  const list = [
    intervention({ device: { type: 'Lave-linge', brand: 'Bosch', model: 'WAW28560FF/07', serial: 'FD 9802 401234' } }),
    intervention({ id: 'i2', ref: '2026-0002', device: { type: 'Four', brand: 'Electrolux', serial: '949496312' } }),
  ]
  const search = createSearchIndex([client], list)
  it('retrouve un dossier par son numéro de série ou son modèle', () => {
    expect(search('FD9802').interventions.map((i) => i.id)).toEqual(['i1'])
    expect(search('waw28560').interventions.map((i) => i.id)).toContain('i1')
    expect(search('949496312').interventions.map((i) => i.id)).toEqual(['i2'])
    expect(search('electrolux').interventions.map((i) => i.id)).toContain('i2')
  })
})

describe('fiches PDF', () => {
  const company = { name: 'Optic Macadré', address: '1 rue Test', phone: '0612121212', email: '', siret: '' }

  it('fiche atelier : chaque appareil du même client porte le numéro de son intervention', () => {
    const a = intervention({ ref: '2026-0011', device: { type: 'Lave-linge', serial: 'SN-AAA' } })
    const b = intervention({ id: 'i2', ref: '2026-0012', title: 'Four froid', device: { type: 'Four', serial: 'SN-BBB' } })
    const ta = pdfContent(buildWorkshopSheet({ intervention: a, client, company, url: 'https://app.test/#/interventions/i1' }))
    const tb = pdfContent(buildWorkshopSheet({ intervention: b, client, company, url: 'https://app.test/#/interventions/i2' }))
    expect(ta).toContain('(2026-0011)')
    expect(ta).not.toContain('2026-0012')
    expect(ta).toContain('SN-AAA')
    expect(tb).toContain('(2026-0012)')
    expect(tb).toContain('SN-BBB')
    for (const t of [ta, tb]) {
      expect(t).toContain('Martine LEFÈVRE')
      expect(t).toContain('06 12 34 56 78')
      expect(t).toContain('martine@example.fr')
      expect(t).toContain('12 rue des Lilas 88000 Épinal')
      expect(t).toContain('Notes : Code portail 1234')
    }
  })

  it('fiche d’enlèvement : mention, signataire et appareil', () => {
    const pickup: Pickup = {
      at: day(2026, 11, 20, 14),
      address: '12 rue des Lilas 88000 Épinal',
      device: { type: 'Lave-linge', brand: 'Bosch' },
      condition: 'Rayures',
      accessories: 'Tuyau de vidange',
      client: { name: 'Martine LEFÈVRE', phone: '0612345678' },
      company,
      terms: 'Diagnostic offert',
      signerName: 'Martine LEFÈVRE',
      signature: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
      signedAt: day(2026, 11, 20, 14),
    }
    const t = pdfContent(buildPickupSheet({ intervention: intervention({ ref: '2026-0042' }), pickup }))
    expect(t).toContain(PICKUP_MENTION)
    expect(t).toContain('(2026-0042)')
    expect(t).toContain('Non connu') // numéro de série absent
    expect(t).toContain('Tuyau de vidange')
    expect(t).toContain('Diagnostic offert')
    expect(t).toMatch(/\/I\d+ Do/) // image de la signature
    expect(t).not.toContain('signature illisible')
  })

  it('remplace les caractères que les polices PDF ne savent pas écrire', () => {
    expect(pdfText('14 h « ok » 🔧')).toBe('14 h « ok » ')
  })
})
