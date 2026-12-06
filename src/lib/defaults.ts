import type { CompanyInfo, Settings, Status, TrackingSettings } from './types'

export const DEFAULT_STATUSES: Status[] = [
  { id: 'nouveau', label: 'Nouveau', color: 'slate', open: true },
  { id: 'rdv', label: 'RDV fixé', color: 'blue', open: true },
  { id: 'devis', label: 'Devis envoyé', color: 'violet', open: true },
  { id: 'accepte', label: 'Accepté', color: 'cyan', open: true },
  { id: 'en-cours', label: 'En cours', color: 'amber', open: true },
  { id: 'attente-pieces', label: 'Attente pièces', color: 'orange', open: true },
  { id: 'termine', label: 'Terminé', color: 'green', open: false },
  { id: 'facture', label: 'Facturé', color: 'teal', open: false },
  { id: 'paye', label: 'Payé', color: 'emerald', open: false },
  { id: 'annule', label: 'Annulé', color: 'gray', open: false },
]

/** Statut qui retire le RDV de l'agenda. */
export const CANCELLED_STATUS = 'annule'

export const DEFAULT_TYPES = [
  'Dépannage électrique',
  'Installation électrique',
  'Mise aux normes',
  'Tableau électrique',
  'Prises et éclairage',
  "Réparation d'appareil",
  'Électroménager',
  'Petits travaux',
  'Diagnostic / devis',
  'Entretien',
]

export const DEFAULT_SMS_TEMPLATE =
  'Bonjour {prenom} {nom}, je vous confirme notre rendez-vous le {date} à {heure} ({adresse}). {signature}'

export const REMINDER_PRESETS = [
  'Rappeler le client',
  'Relancer le devis',
  'Commander la pièce',
  'Récupérer la pièce',
  'Repasser sur le chantier',
]

export const DURATION_OPTIONS: { label: string; minutes: number }[] = [
  { label: '30 min', minutes: 30 },
  { label: '1 h', minutes: 60 },
  { label: '1 h 30', minutes: 90 },
  { label: '2 h', minutes: 120 },
  { label: '3 h', minutes: 180 },
  { label: '4 h', minutes: 240 },
  { label: 'Demi-journée', minutes: 300 },
  { label: 'Journée', minutes: 480 },
]

/** Suggestions pour le type d'appareil. */
export const DEVICE_TYPES = [
  'Lave-linge',
  'Lave-vaisselle',
  'Sèche-linge',
  'Réfrigérateur',
  'Congélateur',
  'Four',
  'Plaque de cuisson',
  'Cuisinière',
  'Micro-ondes',
  'Hotte',
  'Chauffe-eau',
  'Radiateur',
  'Aspirateur',
  'Cafetière / expresso',
  'Robot de cuisine',
  'Outil électroportatif',
  'Téléviseur',
]

export const ACCESSORY_PRESETS = ["Cordon d'alimentation", 'Télécommande', 'Chargeur', 'Batterie', 'Tuyaux', 'Notice', 'Aucun accessoire']

export const CONDITION_PRESETS = ['Bon état général', 'Rayures', 'Traces de chocs', 'Pièce manquante', 'Ne démarre pas']

export const PHOTO_CAPTIONS = ['Plaque signalétique', "État à l'enlèvement", 'État à la réception', 'Pièce à remplacer', 'Avant', 'Après']

/** Mention signée par le client sur la fiche d'enlèvement. */
export const PICKUP_MENTION = "Je confirme l'enlèvement de l'appareil indiqué sur cette fiche."

export function defaultCompany(): CompanyInfo {
  return { name: '', address: '', phone: '', email: '', siret: '' }
}

export function defaultTracking(): TrackingSettings {
  return {
    start: 'first-contact',
    // « Facturé » arrête le suivi ; « Payé » et « Annulé » aussi, sinon ces dossiers monteraient en urgence.
    stopStatuses: ['facture', 'paye', 'annule'],
    reminder: { value: 1, unit: 'weeks', notify: true },
    urgent: { value: 2, unit: 'weeks', notify: true },
    critical: { value: 1, unit: 'months', notify: true },
    notifyHour: 9,
  }
}

export function defaultSettings(): Settings {
  return {
    statuses: DEFAULT_STATUSES.map((s) => ({ ...s })),
    types: [...DEFAULT_TYPES],
    calendarId: null,
    calendarEnabled: false,
    reminderMinutesBefore: 60,
    defaultDurationMin: 60,
    smsTemplate: DEFAULT_SMS_TEMPLATE,
    signature: '',
    company: defaultCompany(),
    pickupTerms: '',
    priceVat: 'ttc',
    tracking: defaultTracking(),
  }
}

/** Complète des réglages enregistrés avec les valeurs par défaut manquantes. */
export function withDefaults(partial: Partial<Settings> | undefined | null): Settings {
  const base = defaultSettings()
  if (!partial) return base
  return {
    ...base,
    ...partial,
    statuses: partial.statuses?.length ? partial.statuses : base.statuses,
    types: partial.types?.length ? partial.types : base.types,
    company: { ...base.company, ...partial.company },
    pickupTerms: partial.pickupTerms ?? base.pickupTerms,
    priceVat: partial.priceVat ?? base.priceVat,
    tracking: {
      ...base.tracking,
      ...partial.tracking,
      reminder: { ...base.tracking.reminder, ...partial.tracking?.reminder },
      urgent: { ...base.tracking.urgent, ...partial.tracking?.urgent },
      critical: { ...base.tracking.critical, ...partial.tracking?.critical },
    },
  }
}
