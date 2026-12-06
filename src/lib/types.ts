export type SyncState = 'ok' | 'pending' | 'error'

export interface Phone {
  label: string
  number: string
}

export interface Address {
  /** Adresse complète sur une ligne, telle qu'affichée et envoyée au GPS. */
  label: string
  street?: string
  postcode?: string
  city?: string
  lat?: number
  lng?: number
}

export interface Client {
  id: string
  firstName: string
  lastName: string
  company?: string
  phones: Phone[]
  email?: string
  address: Address
  notes?: string
  createdAt: number
  updatedAt: number
}

export interface LogEntry {
  id: string
  at: number
  text: string
  kind: 'note' | 'status' | 'system'
}

export interface Reminder {
  id: string
  /** Date et heure du rappel (ms depuis 1970). */
  at: number
  reason: string
  done: boolean
  calendarEventId?: string | null
}

export interface Appointment {
  start: number
  durationMin: number
}

/** Appareil réparé (facultatif : rien pour une installation électrique). */
export interface Device {
  type?: string
  brand?: string
  model?: string
  serial?: string
}

/** Coordonnées de l'entreprise, en tête des fiches PDF. */
export interface CompanyInfo {
  name: string
  address: string
  phone: string
  email: string
  siret: string
}

/**
 * Fiche d'enlèvement signée chez le client.
 * Tout ce qui figure sur le PDF est recopié ici au moment de la signature :
 * le PDF régénéré plus tard est identique à celui remis au client.
 */
export interface Pickup {
  /** Date et heure de prise en charge. */
  at: number
  address: string
  device: Device
  condition?: string
  accessories?: string
  client: { name: string; phone?: string; email?: string }
  company: CompanyInfo
  terms?: string
  /** Prix proposé tel qu'imprimé sur la fiche (ex. « 120,00 € TTC ») ; absent si aucun prix n'est affiché. */
  price?: string
  signerName: string
  /** Signature du client (image PNG en data URL). */
  signature: string
  signedAt: number
}

/** Seuils du suivi des délais. */
export type UrgencyKey = 'reminder' | 'urgent' | 'critical'
export type UrgencyLevel = 'none' | UrgencyKey

export interface Delay {
  value: number
  unit: 'days' | 'weeks' | 'months'
}

export interface Threshold extends Delay {
  /** Notification sur le téléphone (événement dans Google Agenda). */
  notify: boolean
}

export interface TrackingSettings {
  /** first-contact : 1er RDV chez le client, enlèvement ou réception à l'atelier. creation : dès la création. */
  start: 'first-contact' | 'creation'
  /** Statuts qui arrêtent le suivi et annulent les rappels à venir. */
  stopStatuses: string[]
  reminder: Threshold
  urgent: Threshold
  critical: Threshold
  /** Heure des notifications le jour du seuil. */
  notifyHour: number
}

/** Photo rattachée à une intervention (l'image en grand est rangée à part). */
export interface PhotoMeta {
  id: string
  interventionId: string
  clientId: string
  caption: string
  createdAt: number
  width: number
  height: number
  /** Poids de l'image en grand, en octets. */
  size: number
  /** Vignette JPEG en data URL. */
  thumb: string
}

export interface Intervention {
  id: string
  /** Référence lisible, ex. 2026-0142. */
  ref: string
  clientId: string
  type: string
  title: string
  description?: string
  /** Adresse du chantier quand elle diffère de celle du client. */
  siteAddress?: Address | null
  status: string
  appointment?: Appointment | null
  calendarEventId?: string | null
  /** État de la synchronisation Google Agenda (absent = jamais demandé). */
  calendarSync?: SyncState | null
  device?: Device | null
  /** Prix proposé au client, en euros (HT ou TTC selon les réglages). */
  price?: number | null
  /** Date de dépôt ou de réception de l'appareil à l'atelier. */
  receivedAt?: number | null
  /** Premier RDV chez le client : figé une fois l'heure passée, même si le RDV est déplacé ensuite. */
  firstVisitAt?: number | null
  pickup?: Pickup | null
  /** Événements Google Agenda des seuils de délai (rappel, urgence, urgence absolue). */
  deadlineEvents?: Partial<Record<UrgencyKey, { id: string; at: number }>> | null
  /** Dernier niveau d'urgence noté dans le journal. */
  urgencyLogged?: UrgencyLevel | null
  log: LogEntry[]
  reminders: Reminder[]
  createdAt: number
  updatedAt: number
}

export interface Status {
  id: string
  label: string
  /** Couleur du badge (nom de teinte, voir StatusBadge). */
  color: string
  /** Compte comme « chantier en cours » sur l'écran Aujourd'hui. */
  open: boolean
}

/** Mention de TVA à côté des prix : TTC, HT ou TVA non applicable (auto-entrepreneur). */
export type PriceVat = 'ttc' | 'ht' | 'none'

export interface Settings {
  statuses: Status[]
  types: string[]
  /** Agenda Google dédié créé par l'appli. */
  calendarId?: string | null
  calendarEnabled: boolean
  /** Rappel (en minutes) avant un RDV, dans Google Agenda. */
  reminderMinutesBefore: number
  defaultDurationMin: number
  smsTemplate: string
  signature: string
  company: CompanyInfo
  /** Texte libre en bas de la fiche d'enlèvement (conditions, frais de diagnostic…). */
  pickupTerms: string
  /** Les prix proposés sont saisis TTC, HT ou sans TVA. */
  priceVat: PriceVat
  tracking: TrackingSettings
}

export interface AppData {
  clients: Client[]
  interventions: Intervention[]
  settings: Settings
}
