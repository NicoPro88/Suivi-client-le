import { useEffect, useState } from 'react'
import { APP_NAME, DEMO_MODE } from '../config'
import { useStore } from '../data/store'
import { resetDemo } from '../data/localBackend'
import { calendar } from '../lib/calendar'
import { clientsCsv, download, interventionsCsv } from '../lib/csv'
import { DURATION_OPTIONS } from '../lib/defaults'
import { PRICE_VAT_OPTIONS } from '../lib/price'
import { uid } from '../lib/text'
import type { Settings, Status, Threshold, TrackingSettings, UrgencyKey } from '../lib/types'
import { THRESHOLD_NAMES, URGENCY_KEYS, validateThresholds } from '../lib/tracking'
import { Icon } from '../components/Icon'
import { STATUS_COLORS, StatusBadge } from '../components/StatusBadge'
import { Button, Card, Chip, Field, Input, PageTitle, Section, Select, Textarea } from '../components/ui'

interface InstallPrompt extends Event {
  prompt(): Promise<void>
}

function useInstallPrompt() {
  const [evt, setEvt] = useState<InstallPrompt | null>(null)
  useEffect(() => {
    const on = (e: Event) => {
      e.preventDefault()
      setEvt(e as InstallPrompt)
    }
    window.addEventListener('beforeinstallprompt', on)
    return () => window.removeEventListener('beforeinstallprompt', on)
  }, [])
  return evt
}

function ListEditor({ items, onChange, placeholder }: { items: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const [draft, setDraft] = useState('')
  return (
    <div className="space-y-2">
      {items.map((t, idx) => (
        <div key={idx} className="flex gap-2">
          <Input value={t} onChange={(e) => onChange(items.map((x, i) => (i === idx ? e.target.value : x)))} />
          <button type="button" onClick={() => onChange(items.filter((_, i) => i !== idx))} className="grid size-11 shrink-0 place-items-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800" aria-label="Retirer">
            <Icon name="x" />
          </button>
        </div>
      ))}
      <div className="flex gap-2">
        <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={placeholder} />
        <Button
          icon="plus"
          onClick={() => {
            if (!draft.trim()) return
            onChange([...items, draft.trim()])
            setDraft('')
          }}
        >
          Ajouter
        </Button>
      </div>
    </div>
  )
}

function StatusEditor({ statuses, used, onChange }: { statuses: Status[]; used: Set<string>; onChange: (s: Status[]) => void }) {
  const set = (idx: number, patch: Partial<Status>) => onChange(statuses.map((s, i) => (i === idx ? { ...s, ...patch } : s)))
  const move = (idx: number, dir: -1 | 1) => {
    const j = idx + dir
    if (j < 0 || j >= statuses.length) return
    const next = [...statuses]
    ;[next[idx], next[j]] = [next[j], next[idx]]
    onChange(next)
  }
  return (
    <div className="space-y-3">
      {statuses.map((s, idx) => (
        <div key={s.id} className="rounded-xl p-3 ring-1 ring-zinc-200 dark:ring-zinc-700">
          <div className="flex items-center gap-2">
            <Input value={s.label} onChange={(e) => set(idx, { label: e.target.value })} />
            <div className="flex shrink-0">
              <button type="button" onClick={() => move(idx, -1)} className="grid size-9 place-items-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800" aria-label="Monter">
                ↑
              </button>
              <button type="button" onClick={() => move(idx, 1)} className="grid size-9 place-items-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800" aria-label="Descendre">
                ↓
              </button>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
            <StatusBadge status={s} />
            <select value={s.color} onChange={(e) => set(idx, { color: e.target.value })} className="rounded-lg bg-transparent py-1 ring-1 ring-zinc-300 dark:ring-zinc-700" aria-label="Couleur">
              {STATUS_COLORS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={s.open} onChange={(e) => set(idx, { open: e.target.checked })} className="size-4 accent-brand-600" />
              Chantier en cours
            </label>
            {!used.has(s.id) && s.id !== 'annule' && (
              <button type="button" onClick={() => onChange(statuses.filter((_, i) => i !== idx))} className="ml-auto text-red-700 dark:text-red-400">
                Supprimer
              </button>
            )}
          </div>
        </div>
      ))}
      <Button icon="plus" onClick={() => onChange([...statuses, { id: `s-${uid().slice(0, 8)}`, label: 'Nouveau statut', color: 'pink', open: true }])}>
        Ajouter un statut
      </Button>
    </div>
  )
}

const UNITS: { value: Threshold['unit']; label: string }[] = [
  { value: 'days', label: 'jour(s)' },
  { value: 'weeks', label: 'semaine(s)' },
  { value: 'months', label: 'mois' },
]

const THRESHOLD_HINTS: Record<UrgencyKey, string> = {
  reminder: 'Notification sur le téléphone pour relancer le dossier.',
  urgent: 'Le dossier passe en « Urgence ».',
  critical: 'Le dossier passe en « Urgence absolue ». Un mois se compte de date à date.',
}

function TrackingEditor({ value, statuses, onChange, calendarEnabled }: { value: TrackingSettings; statuses: Status[]; onChange: (t: TrackingSettings) => void; calendarEnabled: boolean }) {
  const setThreshold = (k: UrgencyKey, patch: Partial<Threshold>) => onChange({ ...value, [k]: { ...value[k], ...patch } })
  const toggleStop = (id: string, on: boolean) =>
    onChange({ ...value, stopStatuses: on ? [...value.stopStatuses, id] : value.stopStatuses.filter((s) => s !== id) })
  const error = validateThresholds(value)
  return (
    <div className="space-y-5">
      <div>
        <p className="mb-2 text-sm font-semibold">Départ du compteur</p>
        <div className="space-y-2">
          {(
            [
              ['first-contact', 'Premier RDV chez le client, enlèvement ou réception à l’atelier (conseillé)'],
              ['creation', 'Dès la création de l’intervention'],
            ] as const
          ).map(([v, label]) => (
            <label key={v} className="flex items-start gap-3">
              <input type="radio" name="tracking-start" checked={value.start === v} onChange={() => onChange({ ...value, start: v })} className="mt-0.5 size-5 shrink-0 accent-brand-600" />
              <span className="text-sm">{label}</span>
            </label>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-1 text-sm font-semibold">Seuils</p>
        <div className="space-y-3">
          {URGENCY_KEYS.map((k) => (
            <div key={k} className="rounded-xl p-3 ring-1 ring-zinc-200 dark:ring-zinc-700">
              <p className="mb-2 font-semibold">{THRESHOLD_NAMES[k]}</p>
              <div className="flex items-center gap-2">
                <span className="text-sm text-zinc-500">après</span>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={365}
                  value={Number.isNaN(value[k].value) ? '' : value[k].value}
                  onChange={(e) => setThreshold(k, { value: e.target.value === '' ? NaN : Math.round(Number(e.target.value)) })}
                  className="!w-20 shrink-0"
                  aria-label={`${THRESHOLD_NAMES[k]} : délai`}
                />
                <Select value={value[k].unit} onChange={(e) => setThreshold(k, { unit: e.target.value as Threshold['unit'] })} className="min-w-0 flex-1" aria-label={`${THRESHOLD_NAMES[k]} : unité`}>
                  {UNITS.map((u) => (
                    <option key={u.value} value={u.value}>
                      {u.label}
                    </option>
                  ))}
                </Select>
              </div>
              <p className="mt-1.5 text-xs text-zinc-500">{THRESHOLD_HINTS[k]}</p>
              <label className="mt-2 flex items-center gap-2 text-sm">
                <input type="checkbox" checked={value[k].notify} onChange={(e) => setThreshold(k, { notify: e.target.checked })} className="size-4 accent-brand-600" />
                Notification sur le téléphone
              </label>
            </div>
          ))}
        </div>
        {error && <p className="mt-2 text-sm font-semibold text-red-700 dark:text-red-400">{error}</p>}
        <p className="mt-2 text-xs text-zinc-500">
          {calendarEnabled
            ? `Les notifications arrivent par ton agenda Google « Interventions », à ${value.notifyHour} h le jour du seuil, même appli fermée. Touche la notification puis le lien pour ouvrir le dossier.`
            : 'Connecte Google Agenda (plus haut) pour recevoir les notifications sur le téléphone, même appli fermée.'}
        </p>
        <Field label="Heure des notifications">
          <Select value={value.notifyHour} onChange={(e) => onChange({ ...value, notifyHour: Number(e.target.value) })}>
            {[7, 8, 9, 10, 12, 14, 17, 18].map((h) => (
              <option key={h} value={h}>
                {h} h
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div>
        <p className="mb-1 text-sm font-semibold">Arrêt du compteur</p>
        <p className="mb-2 text-xs text-zinc-500">Quand le dossier passe à l'un de ces statuts, le suivi s'arrête et les rappels à venir sont annulés.</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {statuses.map((s) => (
            <label key={s.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={value.stopStatuses.includes(s.id)} onChange={(e) => toggleStop(s.id, e.target.checked)} className="size-4 accent-brand-600" />
              <StatusBadge status={s} />
            </label>
          ))}
        </div>
        {value.stopStatuses.length === 0 && <p className="mt-2 text-sm font-semibold text-amber-700">Aucun statut coché : le suivi ne s'arrêtera jamais.</p>}
      </div>
    </div>
  )
}

export function SettingsPage({ onLogout }: { onLogout?: () => void }) {
  const store = useStore()
  const { data } = store
  const [draft, setDraft] = useState<Settings>(data.settings)
  const [busy, setBusy] = useState(false)
  const install = useInstallPrompt()
  useEffect(() => {
    setDraft(data.settings)
  }, [data.settings])
  const dirty = JSON.stringify(draft) !== JSON.stringify(data.settings)
  const trackingError = validateThresholds(draft.tracking)
  const used = new Set(data.interventions.map((i) => i.status))

  const save = () => {
    store.saveSettings({ ...draft, types: draft.types.map((t) => t.trim()).filter(Boolean), statuses: draft.statuses.map((s) => ({ ...s, label: s.label.trim() || 'Sans nom' })) })
    store.notify('Réglages enregistrés.')
  }

  return (
    <div>
      <PageTitle title="Réglages" />

      <Section title="Google Agenda">
        <Card className="space-y-3">
          {!calendar.available ? (
            <p className="text-sm text-zinc-600">Google Agenda n'est pas encore configuré (voir le guide de mise en place).</p>
          ) : data.settings.calendarEnabled ? (
            <>
              <p className="flex items-center gap-2 font-semibold text-green-700 dark:text-green-400">
                <Icon name="check" /> Connecté à l'agenda « {APP_NAME} – Interventions »
              </p>
              <Field label="Notification avant un RDV">
                <Select value={draft.reminderMinutesBefore} onChange={(e) => setDraft({ ...draft, reminderMinutesBefore: Number(e.target.value) })}>
                  {[15, 30, 60, 120, 1440].map((m) => (
                    <option key={m} value={m}>
                      {m === 1440 ? 'La veille (24 h avant)' : m >= 60 ? `${m / 60} h avant` : `${m} min avant`}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button icon="refresh" disabled={store.syncing} onClick={() => void store.syncAll()}>
                  {store.pendingSync ? `Synchroniser (${store.pendingSync})` : 'Tout est synchronisé'}
                </Button>
                <Button variant="ghost" onClick={() => store.disconnectCalendar()}>
                  Déconnecter
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-zinc-600 dark:text-zinc-300">
                L'appli crée un agenda « {APP_NAME} – Interventions » dans ton compte Google. Elle n'a accès qu'à cet agenda-là, pas au reste.
              </p>
              <Button
                variant="primary"
                icon="calendar"
                disabled={busy}
                onClick={async () => {
                  setBusy(true)
                  try {
                    await store.connectCalendar()
                  } catch (e) {
                    store.notify(`Connexion impossible : ${(e as Error).message}`, 'error')
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                {busy ? 'Connexion…' : 'Connecter Google Agenda'}
              </Button>
            </>
          )}
        </Card>
      </Section>

      <Section title="Rendez-vous et SMS">
        <Card className="space-y-4">
          <Field label="Durée par défaut d'un RDV">
            <Select value={draft.defaultDurationMin} onChange={(e) => setDraft({ ...draft, defaultDurationMin: Number(e.target.value) })}>
              {DURATION_OPTIONS.map((d) => (
                <option key={d.minutes} value={d.minutes}>
                  {d.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="SMS de confirmation" hint="Mots remplacés : {prenom} {nom} {date} {heure} {adresse} {type} {signature}">
            <Textarea value={draft.smsTemplate} onChange={(e) => setDraft({ ...draft, smsTemplate: e.target.value })} rows={4} />
          </Field>
          <Field label="Signature">
            <Input value={draft.signature} onChange={(e) => setDraft({ ...draft, signature: e.target.value })} placeholder="Ex. : Nicolas, électricien – 06 …" />
          </Field>
        </Card>
      </Section>

      <Section title="Suivi des délais">
        <Card>
          <TrackingEditor value={draft.tracking} statuses={draft.statuses} calendarEnabled={data.settings.calendarEnabled} onChange={(tracking) => setDraft({ ...draft, tracking })} />
        </Card>
      </Section>

      <Section title="Mon entreprise (en-tête des fiches)">
        <Card className="space-y-3">
          <Field label="Nom">
            <Input value={draft.company.name} onChange={(e) => setDraft({ ...draft, company: { ...draft.company, name: e.target.value } })} placeholder="Optic Macadré" />
          </Field>
          <Field label="Adresse">
            <Input value={draft.company.address} onChange={(e) => setDraft({ ...draft, company: { ...draft.company, address: e.target.value } })} />
          </Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Téléphone">
              <Input type="tel" value={draft.company.phone} onChange={(e) => setDraft({ ...draft, company: { ...draft.company, phone: e.target.value } })} />
            </Field>
            <Field label="E-mail">
              <Input type="email" value={draft.company.email} onChange={(e) => setDraft({ ...draft, company: { ...draft.company, email: e.target.value } })} />
            </Field>
          </div>
          <Field label="SIRET">
            <Input inputMode="numeric" value={draft.company.siret} onChange={(e) => setDraft({ ...draft, company: { ...draft.company, siret: e.target.value } })} />
          </Field>
          <p className="text-xs text-zinc-500">Ton logo est ajouté automatiquement en haut des fiches.</p>
        </Card>
      </Section>

      <Section title="Prix proposés">
        <Card className="space-y-2">
          <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">Les prix que tu tapes sont :</p>
          <div className="flex flex-wrap gap-2">
            {PRICE_VAT_OPTIONS.map((o) => (
              <Chip key={o.id} active={draft.priceVat === o.id} onClick={() => setDraft({ ...draft, priceVat: o.id })}>
                {o.label}
              </Chip>
            ))}
          </div>
          <p className="text-xs text-zinc-500">
            {PRICE_VAT_OPTIONS.find((o) => o.id === draft.priceVat)?.hint} La mention s'affiche à côté du prix dans l'appli et sur les fiches. Les fiches déjà signées ne changent pas.
          </p>
        </Card>
      </Section>

      <Section title="Fiche d'enlèvement">
        <Card>
          <Field label="Texte en bas de la fiche (facultatif)" hint="Conditions, frais de diagnostic, délai pour récupérer l'appareil… Il est recopié sur chaque fiche signée.">
            <Textarea value={draft.pickupTerms} onChange={(e) => setDraft({ ...draft, pickupTerms: e.target.value })} rows={4} />
          </Field>
        </Card>
      </Section>

      <Section title="Types d'intervention">
        <Card>
          <ListEditor items={draft.types} onChange={(types) => setDraft({ ...draft, types })} placeholder="Nouveau type" />
        </Card>
      </Section>

      <Section title="Statuts">
        <Card>
          <StatusEditor statuses={draft.statuses} used={used} onChange={(statuses) => setDraft({ ...draft, statuses })} />
        </Card>
      </Section>

      {dirty && (
        <div className="sticky bottom-24 z-30 mt-4 md:bottom-4">
          <Button variant="primary" size="lg" icon="check" className="w-full shadow-lg" onClick={save} disabled={Boolean(trackingError)}>
            {trackingError ? 'Seuils à corriger' : 'Enregistrer les réglages'}
          </Button>
        </div>
      )}

      <Section title="Export">
        <Card className="flex flex-col gap-2 sm:flex-row">
          <Button icon="download" className="flex-1" onClick={() => download(`clients-${new Date().toISOString().slice(0, 10)}.csv`, clientsCsv(data.clients))}>
            Clients (Excel)
          </Button>
          <Button icon="download" className="flex-1" onClick={() => download(`interventions-${new Date().toISOString().slice(0, 10)}.csv`, interventionsCsv(data))}>
            Interventions (Excel)
          </Button>
        </Card>
      </Section>

      <Section title="Application">
        <Card className="space-y-3 text-sm">
          {install ? (
            <Button variant="primary" icon="download" onClick={() => void install.prompt()}>
              Installer {APP_NAME} sur cet appareil
            </Button>
          ) : (
            <p className="text-zinc-600 dark:text-zinc-300">
              Pour l'installer : dans Chrome, menu ⋮ puis « Ajouter à l'écran d'accueil » (téléphone) ou l'icône d'installation dans la barre d'adresse (PC).
            </p>
          )}
          <p className="text-zinc-500">Données hébergées chez Google (Firebase), en Europe. Seul ton compte y a accès.</p>
          {DEMO_MODE ? (
            <Button
              variant="danger"
              onClick={() => {
                if (!window.confirm('Remettre les données de démo à zéro ?')) return
                resetDemo()
                window.location.reload()
              }}
            >
              Réinitialiser la démo
            </Button>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-zinc-600 dark:text-zinc-300">{store.user.email}</span>
              <Button variant="ghost" icon="logout" onClick={onLogout}>
                Se déconnecter
              </Button>
            </div>
          )}
        </Card>
      </Section>
    </div>
  )
}
