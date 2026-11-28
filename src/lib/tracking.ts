import type { Delay, Intervention, Settings, TrackingSettings, UrgencyKey, UrgencyLevel } from './types'
import { addDays, atHour, formatShortDay, startOfDay } from './dates'

/**
 * Suivi des délais d'intervention.
 * Le compteur part du premier contact (RDV chez le client, enlèvement ou réception à l'atelier)
 * ou de la création du dossier, selon les réglages. Il s'arrête quand le dossier passe
 * à un des statuts choisis (« Facturé » par défaut).
 */

export const URGENCY_KEYS: UrgencyKey[] = ['reminder', 'urgent', 'critical']

export const URGENCY_RANK: Record<UrgencyLevel, number> = { none: 0, reminder: 1, urgent: 2, critical: 3 }

/** Nom du seuil dans les réglages. */
export const THRESHOLD_NAMES: Record<UrgencyKey, string> = {
  reminder: 'Rappel',
  urgent: 'Urgence',
  critical: 'Urgence absolue',
}

/** Libellé du badge sur un dossier qui a passé le seuil. */
export const LEVEL_LABELS: Record<UrgencyKey, string> = {
  reminder: 'À relancer',
  urgent: 'Urgence',
  critical: 'Urgence absolue',
}

export type StartSource = 'visit' | 'pickup' | 'reception' | 'creation'

export const START_LABELS: Record<StartSource, string> = {
  visit: 'RDV chez le client',
  pickup: 'enlèvement chez le client',
  reception: "réception à l'atelier",
  creation: 'création du dossier',
}

/** Ajoute des mois de date à date : le 31 janvier + 1 mois = le 28 (ou 29) février. */
export function addMonths(ms: number, months: number): number {
  const d = new Date(ms)
  const day = d.getDate()
  d.setDate(1)
  d.setMonth(d.getMonth() + months)
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
  d.setDate(Math.min(day, lastDay))
  return d.getTime()
}

export function addDelay(ms: number, delay: Delay): number {
  if (delay.unit === 'months') return addMonths(ms, delay.value)
  return addDays(ms, delay.unit === 'weeks' ? delay.value * 7 : delay.value)
}

export function delayLabel(d: Delay): string {
  const n = d.value
  if (d.unit === 'months') return `${n} mois`
  if (d.unit === 'weeks') return `${n} semaine${n > 1 ? 's' : ''}`
  return `${n} jour${n > 1 ? 's' : ''}`
}

/**
 * Vérifie que les seuils sont dans l'ordre (rappel, puis urgence, puis urgence absolue),
 * quelle que soit la date de départ : 4 semaines et 1 mois tombent le même jour en février.
 * Renvoie le message d'erreur à afficher, ou null si tout va bien.
 */
export function validateThresholds(t: Pick<TrackingSettings, UrgencyKey>): string | null {
  for (const k of URGENCY_KEYS) {
    const v = t[k].value
    if (!Number.isInteger(v) || v < 1) return `${THRESHOLD_NAMES[k]} : indique un nombre entier, au moins 1.`
    if (v > 365) return `${THRESHOLD_NAMES[k]} : délai trop long.`
  }
  const first = new Date(2024, 0, 1).getTime()
  for (let day = 0; day < 1461; day++) {
    const start = addDays(first, day)
    const [a, b, c] = URGENCY_KEYS.map((k) => addDelay(start, t[k]))
    if (a >= b) return `Le rappel (${delayLabel(t.reminder)}) doit tomber avant l'urgence (${delayLabel(t.urgent)}).`
    if (b >= c) return `L'urgence (${delayLabel(t.urgent)}) doit tomber avant l'urgence absolue (${delayLabel(t.critical)}).`
  }
  return null
}

export interface TrackingStart {
  at: number
  source: StartSource
}

/**
 * Point de départ du compteur. Il peut être dans le futur (RDV prévu) :
 * les notifications sont alors déjà placées dans l'agenda.
 */
export function trackingStart(i: Intervention, t: TrackingSettings): TrackingStart | null {
  if (t.start === 'creation') return { at: i.createdAt, source: 'creation' }
  const candidates: TrackingStart[] = []
  const visit = i.firstVisitAt ?? i.appointment?.start
  if (visit != null) candidates.push({ at: visit, source: 'visit' })
  if (i.pickup?.at != null) candidates.push({ at: i.pickup.at, source: 'pickup' })
  if (i.receivedAt != null) candidates.push({ at: i.receivedAt, source: 'reception' })
  if (!candidates.length) return null
  return candidates.reduce((a, b) => (b.at < a.at ? b : a))
}

export interface ThresholdDate {
  key: UrgencyKey
  /** Jour du seuil, à minuit. */
  at: number
  reached: boolean
}

export interface TrackingInfo {
  /** Le dossier est à un statut qui arrête le suivi. */
  stopped: boolean
  start: TrackingStart | null
  /** Le compteur tourne (départ passé, suivi pas arrêté). */
  running: boolean
  /** Jours écoulés depuis le départ. */
  elapsedDays: number
  level: UrgencyLevel
  thresholds: ThresholdDate[]
  next: ThresholdDate | null
}

export function trackingInfo(i: Intervention, settings: Pick<Settings, 'tracking'>, now = Date.now()): TrackingInfo {
  const t = settings.tracking
  const stopped = t.stopStatuses.includes(i.status)
  const start = trackingStart(i, t)
  if (!start) return { stopped, start: null, running: false, elapsedDays: 0, level: 'none', thresholds: [], next: null }
  const base = startOfDay(start.at)
  const thresholds = URGENCY_KEYS.map((key) => {
    const at = addDelay(base, t[key])
    return { key, at, reached: at <= now }
  })
  const running = !stopped && start.at <= now
  const elapsedDays = start.at <= now ? Math.round((startOfDay(now) - base) / 86_400_000) : 0
  let level: UrgencyLevel = 'none'
  if (running) for (const th of thresholds) if (th.reached) level = th.key
  const next = stopped ? null : (thresholds.find((th) => !th.reached) ?? null)
  return { stopped, start, running, elapsedDays, level, thresholds, next }
}

export function elapsedLabel(days: number): string {
  if (days <= 0) return "aujourd'hui"
  if (days === 1) return 'depuis 1 jour'
  return `depuis ${days} jours`
}

/** Notifications de seuil à placer dans l'agenda : seulement celles à venir. */
export function wantedDeadlineEvents(i: Intervention, settings: Pick<Settings, 'tracking'>, now = Date.now()): { key: UrgencyKey; at: number }[] {
  const info = trackingInfo(i, settings, now)
  if (info.stopped || !info.start) return []
  const t = settings.tracking
  return info.thresholds
    .filter((th) => t[th.key].notify)
    .map((th) => ({ key: th.key, at: atHour(th.at, t.notifyHour) }))
    .filter((e) => e.at > now)
}

/** Les notifications de seuil dans l'agenda sont-elles à jour ? */
export function deadlineEventsNeedSync(i: Intervention, settings: Pick<Settings, 'tracking'>, now = Date.now()): boolean {
  const wanted = wantedDeadlineEvents(i, settings, now)
  const stored = i.deadlineEvents ?? {}
  for (const w of wanted) {
    const s = stored[w.key]
    if (!s?.id || s.at !== w.at) return true
  }
  return URGENCY_KEYS.some((k) => {
    const s = stored[k]
    return s?.id && s.at > now && !wanted.some((w) => w.key === k)
  })
}

/** Phrase courte pour le journal du dossier. */
export function levelLogText(level: UrgencyKey, info: TrackingInfo): string {
  const since = info.start ? ` : ${START_LABELS[info.start.source]} le ${formatShortDay(info.start.at)}` : ''
  return `Passage en ${LEVEL_LABELS[level]}${since}`
}
