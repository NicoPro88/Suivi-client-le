import { useMemo, useState, type FormEvent } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { useStore } from '../data/store'
import { DURATION_OPTIONS } from '../lib/defaults'
import { addDays, atHour, fromLocalInput, startOfDay, toLocalInput } from '../lib/dates'
import { createSearchIndex } from '../lib/search'
import { parsePrice, priceInput, vatShort } from '../lib/price'
import { fullName } from '../lib/text'
import type { Address, Device } from '../lib/types'
import { AddressInput } from '../components/AddressInput'
import { cleanDevice, DeviceFields, hasDevice } from '../components/DeviceFields'
import { Button, Card, Chip, Field, Input, PageTitle, Select, Textarea } from '../components/ui'

function ClientPicker({ onPick }: { onPick: (id: string) => void }) {
  const { data } = useStore()
  const [q, setQ] = useState('')
  const search = useMemo(() => createSearchIndex(data.clients, []), [data.clients])
  const hits = q.trim() ? search(q).clients.slice(0, 6) : []
  return (
    <div>
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher le client (nom, téléphone…)" autoFocus />
      {hits.length > 0 && (
        <ul className="mt-2 divide-y divide-zinc-100 overflow-hidden rounded-xl ring-1 ring-zinc-200 dark:divide-zinc-800 dark:ring-zinc-700">
          {hits.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onPick(c.id)} className="w-full px-3.5 py-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800">
                <span className="font-semibold">{fullName(c)}</span>
                <span className="ml-2 text-sm text-zinc-500">{c.address?.city}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function InterventionFormPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const store = useStore()
  const navigate = useNavigate()
  const { settings } = store.data
  const existing = id ? store.data.interventions.find((i) => i.id === id) : undefined

  const [clientId, setClientId] = useState(existing?.clientId ?? params.get('client') ?? '')
  const client = store.data.clients.find((c) => c.id === clientId)
  const [type, setType] = useState(existing?.type ?? '')
  const [customType, setCustomType] = useState(existing && !settings.types.includes(existing.type))
  const [title, setTitle] = useState(existing?.title ?? '')
  const [description, setDescription] = useState(existing?.description ?? '')
  const [price, setPrice] = useState(() => priceInput(existing?.price))
  const [otherSite, setOtherSite] = useState(Boolean(existing?.siteAddress?.label))
  const [siteAddress, setSiteAddress] = useState<Address>(existing?.siteAddress ?? { label: '' })
  const [withRdv, setWithRdv] = useState(existing ? Boolean(existing.appointment) : true)
  const [start, setStart] = useState(() => toLocalInput(existing?.appointment?.start ?? atHour(addDays(Date.now(), 1), 9)))
  const [duration, setDuration] = useState(existing?.appointment?.durationMin ?? settings.defaultDurationMin)
  const [device, setDevice] = useState<Device>(existing?.device ?? {})
  const [showDevice, setShowDevice] = useState(existing ? hasDevice(existing.device) : true)
  const [atWorkshop, setAtWorkshop] = useState(Boolean(existing?.receivedAt))
  const [receivedDay, setReceivedDay] = useState(() => toLocalInput(existing?.receivedAt ?? Date.now()).slice(0, 10))
  const [error, setError] = useState('')

  if (id && !existing) return <PageTitle title="Intervention introuvable" back="/interventions" />

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!clientId || !client) return setError('Choisis le client.')
    if (!type.trim()) return setError("Choisis le type d'intervention.")
    const priceValue = parsePrice(price)
    if (priceValue != null && Number.isNaN(priceValue)) return setError('Le prix proposé n’est pas compris : écris par exemple 120 ou 85,50.')
    const startMs = withRdv ? fromLocalInput(start) : null
    if (withRdv && !startMs) return setError('Indique la date et l’heure du rendez-vous.')
    const appointment = withRdv && startMs ? { start: startMs, durationMin: duration } : null
    const receivedMs = atWorkshop ? fromLocalInput(`${receivedDay}T09:00`) : null
    if (atWorkshop && !receivedMs) return setError("Indique la date de dépôt à l'atelier.")
    // Même jour qu'avant : on garde l'heure exacte enregistrée avec le bouton « Appareil reçu ».
    const receivedAt =
      receivedMs && existing?.receivedAt && startOfDay(existing.receivedAt) === startOfDay(receivedMs) ? existing.receivedAt : receivedMs
    // Nouveau dossier : « RDV fixé » s'il y a un RDV, sinon « Nouveau ».
    const status = existing?.status ?? (appointment ? 'rdv' : 'nouveau')
    const newId = store.saveIntervention({
      ...(existing ?? {}),
      id: existing?.id,
      clientId,
      type: type.trim(),
      title: title.trim() || type.trim(),
      description: description.trim() || undefined,
      price: priceValue,
      siteAddress: otherSite && siteAddress.label.trim() ? siteAddress : null,
      status,
      appointment,
      device: showDevice ? cleanDevice(device) : (existing?.device ?? null),
      receivedAt,
    })
    store.notify(existing ? 'Intervention mise à jour.' : appointment ? 'Intervention créée, RDV envoyé à l’agenda.' : 'Intervention créée.')
    navigate(`/interventions/${newId}`, { replace: true })
  }

  return (
    <form onSubmit={onSubmit}>
      <PageTitle
        title={existing ? "Modifier l'intervention" : 'Nouvelle intervention'}
        subtitle={existing ? `Réf. ${existing.ref}` : undefined}
        back={existing ? `/interventions/${existing.id}` : client ? `/clients/${client.id}` : '/'}
      />

      <Card className="mt-4 space-y-4">
        <Field label="Client">
          {client ? (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-zinc-50 px-3.5 py-2.5 ring-1 ring-zinc-200 dark:bg-zinc-800 dark:ring-zinc-700">
              <span className="font-semibold">{fullName(client)}</span>
              {!existing && (
                <button type="button" className="text-sm font-semibold text-brand-700 dark:text-brand-300" onClick={() => setClientId('')}>
                  Changer
                </button>
              )}
            </div>
          ) : (
            <ClientPicker onPick={setClientId} />
          )}
        </Field>

        <div>
          <span className="mb-1.5 block text-sm font-semibold text-zinc-700 dark:text-zinc-300">Type</span>
          <div className="flex flex-wrap gap-2">
            {settings.types.map((t) => (
              <Chip
                key={t}
                active={!customType && type === t}
                onClick={() => {
                  setCustomType(false)
                  setType(t)
                }}
              >
                {t}
              </Chip>
            ))}
            <Chip
              active={Boolean(customType)}
              onClick={() => {
                setCustomType(true)
                setType('')
              }}
            >
              Autre…
            </Chip>
          </div>
          {customType && <Input className="mt-2" value={type} onChange={(e) => setType(e.target.value)} placeholder="Type d'intervention" autoFocus />}
        </div>

        <Field label="Intitulé" hint="En quelques mots : ce qui est à faire.">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex. : disjoncteur qui saute dans la cuisine" />
        </Field>

        <Field label="Détails (facultatif)">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Symptômes, matériel, accès…" />
        </Field>

        <Field label="Prix proposé au client (facultatif)" hint="Le montant annoncé au client. Il figure sur la fiche atelier et la fiche d'enlèvement.">
          <div className="flex items-center gap-2">
            <Input
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              inputMode="decimal"
              autoComplete="off"
              placeholder="Ex. : 120 ou 85,50"
              className="max-w-40 text-right"
            />
            <span className="text-sm font-semibold text-zinc-600 dark:text-zinc-400">{vatShort(settings.priceVat)}</span>
          </div>
        </Field>

        <label className="flex items-center gap-3">
          <input type="checkbox" checked={otherSite} onChange={(e) => setOtherSite(e.target.checked)} className="size-5 accent-brand-600" />
          <span className="text-sm font-semibold">Le chantier est à une autre adresse</span>
        </label>
        {otherSite && (
          <Field label="Adresse du chantier" hint={client?.address?.label ? `Adresse du client : ${client.address.label}` : undefined}>
            <AddressInput value={siteAddress} onChange={setSiteAddress} />
          </Field>
        )}
      </Card>

      <Card className="mt-4 space-y-4">
        {showDevice ? (
          <>
            <p className="font-semibold">Appareil (facultatif)</p>
            <DeviceFields value={device} onChange={setDevice} />
          </>
        ) : (
          <button type="button" className="text-sm font-semibold text-brand-700 dark:text-brand-300" onClick={() => setShowDevice(true)}>
            + Renseigner l'appareil (type, marque, modèle, n° de série)
          </button>
        )}
      </Card>

      <Card className="mt-4 space-y-4">
        <label className="flex items-center gap-3">
          <input type="checkbox" checked={withRdv} onChange={(e) => setWithRdv(e.target.checked)} className="size-5 accent-brand-600" />
          <span className="font-semibold">Fixer un rendez-vous</span>
        </label>
        {withRdv && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr]">
            <Field label="Date et heure">
              <Input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} step={900} />
            </Field>
            <Field label="Durée">
              <Select value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
                {DURATION_OPTIONS.map((d) => (
                  <option key={d.minutes} value={d.minutes}>
                    {d.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        )}
        {withRdv && store.data.settings.calendarEnabled && <p className="text-xs text-zinc-500">Le RDV sera ajouté à ton Google Agenda « Interventions ».</p>}
        <label className="flex items-center gap-3 border-t border-zinc-100 pt-4 dark:border-zinc-800">
          <input type="checkbox" checked={atWorkshop} onChange={(e) => setAtWorkshop(e.target.checked)} className="size-5 accent-brand-600" />
          <span className="font-semibold">Appareil déposé à l'atelier</span>
        </label>
        {atWorkshop && (
          <Field label="Date de dépôt">
            <Input type="date" value={receivedDay} onChange={(e) => setReceivedDay(e.target.value)} />
          </Field>
        )}
        {settings.tracking.start === 'first-contact' && (
          <p className="text-xs text-zinc-500">Le suivi du délai démarre au premier RDV chez le client ou au dépôt à l'atelier.</p>
        )}
      </Card>

      {error && <p className="mt-3 font-semibold text-red-700">{error}</p>}

      <Button type="submit" variant="primary" size="lg" icon="check" className="mt-4 w-full">
        Enregistrer
      </Button>
    </form>
  )
}
