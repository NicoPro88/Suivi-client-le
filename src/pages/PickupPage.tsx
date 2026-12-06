import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useStore } from '../data/store'
import { ACCESSORY_PRESETS, CONDITION_PRESETS, PICKUP_MENTION } from '../lib/defaults'
import { fromLocalInput, toLocalInput } from '../lib/dates'
import { pickupPdf } from '../lib/documents'
import { interventionAddress } from '../lib/links'
import { pdfDateTime } from '../lib/pdfDates'
import { parsePrice, priceInput, priceLabel, vatShort } from '../lib/price'
import { formatPhone, fullName } from '../lib/text'
import type { Device, Pickup } from '../lib/types'
import { DeviceFields } from '../components/DeviceFields'
import { Icon } from '../components/Icon'
import { PdfActions } from '../components/PdfActions'
import { SignaturePad, type SignaturePadHandle } from '../components/SignaturePad'
import { Button, Card, Chip, Field, Input, PageTitle, Textarea } from '../components/ui'

/** Ajoute un élément à une liste séparée par des virgules (boutons rapides). */
function appendItem(text: string, item: string): string {
  const parts = text
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
  return parts.includes(item) ? text : [...parts, item].join(', ')
}

function Row({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="py-1.5">
      <div className="text-xs text-zinc-500">{label}</div>
      <div className="font-semibold whitespace-pre-line">{value?.trim() || '–'}</div>
    </div>
  )
}

/** Fiche d'enlèvement : préparation, signature du client sur le téléphone, puis PDF signé. */
export function PickupPage() {
  const { id } = useParams()
  const store = useStore()
  const navigate = useNavigate()
  const { data } = store
  const i = data.interventions.find((x) => x.id === id)
  const client = i ? data.clients.find((c) => c.id === i.clientId) : undefined

  const [step, setStep] = useState<'form' | 'sign' | 'done'>(i?.pickup ? 'done' : 'form')
  const source = i?.pickup
  const [at, setAt] = useState(() => toLocalInput(source?.at ?? Date.now()))
  const [address, setAddress] = useState(source?.address ?? (i ? (interventionAddress(i, client)?.label ?? '') : ''))
  const [device, setDevice] = useState<Device>(source?.device ?? i?.device ?? {})
  const [condition, setCondition] = useState(source?.condition ?? '')
  const [accessories, setAccessories] = useState(source?.accessories ?? '')
  const [price, setPrice] = useState(() => priceInput(i?.price))
  const [signerName, setSignerName] = useState(source?.signerName ?? (client ? fullName(client) : ''))
  const [error, setError] = useState('')
  const [empty, setEmpty] = useState(true)
  const pad = useRef<SignaturePadHandle>(null)

  if (!i) return <PageTitle title={store.ready ? 'Intervention introuvable' : 'Chargement…'} back="/interventions" />

  const back = `/interventions/${i.id}`
  const phone = client?.phones?.find((p) => p.number)?.number
  const priceValue = parsePrice(price)
  const draft = (): Omit<Pickup, 'signature' | 'signedAt'> => ({
    at: fromLocalInput(at) ?? Date.now(),
    address: address.trim(),
    device: Object.fromEntries(Object.entries(device).map(([k, v]) => [k, v?.trim()]).filter(([, v]) => v)) as Device,
    condition: condition.trim(),
    accessories: accessories.trim(),
    client: { name: client ? fullName(client) : 'Client', phone, email: client?.email },
    company: { ...data.settings.company },
    terms: data.settings.pickupTerms.trim(),
    // Le prix est recopié tel qu'imprimé : la fiche régénérée plus tard reste identique.
    ...(priceValue != null && !Number.isNaN(priceValue) ? { price: priceLabel(priceValue, data.settings.priceVat) } : {}),
    signerName: signerName.trim(),
  })

  if (step === 'done' && i.pickup) {
    const p = i.pickup
    const signature = data.settings.signature?.trim()
    return (
      <div>
        <PageTitle title="Fiche d'enlèvement" subtitle={`Dossier ${i.ref}`} back={back} />
        <Card className="mt-4 space-y-3">
          <p className="flex items-center gap-2 font-semibold text-green-700 dark:text-green-400">
            <Icon name="check" /> Signée par {p.signerName}
          </p>
          <p className="text-sm text-zinc-600 dark:text-zinc-300">
            Le {pdfDateTime(p.signedAt)}. La fiche signée est gardée dans le dossier : tu peux la renvoyer ou l'imprimer quand tu veux.
          </p>
          <PdfActions
            auto
            version={String(p.signedAt)}
            make={() => pickupPdf(i, p)}
            shareLabel="Envoyer au client"
            shareText={`Bonjour, voici votre fiche d'enlèvement signée (dossier ${i.ref}).${signature ? ` ${signature}` : ''}`}
          />
        </Card>
        <Card className="mt-3">
          <Row label="Appareil" value={[p.device.type, p.device.brand, p.device.model].filter(Boolean).join(' · ')} />
          <Row label="N° de série" value={p.device.serial || 'Non connu'} />
          <Row label="État apparent" value={p.condition} />
          <Row label="Accessoires emportés" value={p.accessories} />
          {p.price && <Row label="Prix proposé" value={p.price} />}
          <Row label="Adresse d'enlèvement" value={p.address} />
          <img src={p.signature} alt="Signature du client" className="mt-2 max-h-28 rounded-lg bg-white p-2 ring-1 ring-zinc-200" />
        </Card>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <Button variant="primary" icon="back" className="flex-1" onClick={() => navigate(back)}>
            Retour au dossier
          </Button>
          <Button
            className="flex-1"
            icon="edit"
            onClick={() => {
              if (window.confirm('Refaire la fiche ? Une nouvelle signature remplacera celle-ci.')) setStep('form')
            }}
          >
            Refaire la fiche
          </Button>
        </div>
      </div>
    )
  }

  if (step === 'sign') {
    const d = draft()
    return (
      <div>
        <PageTitle title="Signature du client" subtitle="Tends le téléphone au client : il relit puis signe en bas." back={back} />
        <Card className="mt-4">
          <div className="flex items-start justify-between gap-3 border-b border-zinc-200 pb-3 dark:border-zinc-700">
            <div>
              <p className="text-lg font-extrabold">Fiche d'enlèvement</p>
              <p className="text-sm text-zinc-500">{d.company.name || 'Justificatif de prise en charge'}</p>
            </div>
            <div className="rounded-xl px-3 py-1.5 text-center ring-2 ring-zinc-900 dark:ring-zinc-100">
              <div className="text-[10px] font-bold text-zinc-500 uppercase">Dossier</div>
              <div className="text-lg font-extrabold">{i.ref}</div>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
            <Row label="Client" value={d.client.name} />
            <Row label="Date de prise en charge" value={pdfDateTime(d.at)} />
            <Row label="Adresse d'enlèvement" value={d.address} />
            <Row label="Contact" value={[d.client.phone && formatPhone(d.client.phone), d.client.email].filter(Boolean).join(' · ')} />
            <Row label="Appareil" value={[d.device.type, d.device.brand, d.device.model].filter(Boolean).join(' · ') || 'Non renseigné'} />
            <Row label="N° de série" value={d.device.serial || 'Non connu'} />
            <Row label="État apparent" value={d.condition || 'Non précisé'} />
            <Row label="Accessoires emportés" value={d.accessories || 'Aucun'} />
            {d.price && <Row label="Prix proposé" value={d.price} />}
          </div>
          {d.terms && <p className="mt-2 text-xs whitespace-pre-line text-zinc-500">{d.terms}</p>}
          <div className="mt-4 border-t border-zinc-200 pt-4 dark:border-zinc-700">
            <p className="font-bold">{PICKUP_MENTION}</p>
            <p className="mt-1 mb-2 text-sm text-zinc-500">Signez avec le doigt dans le cadre :</p>
            <SignaturePad ref={pad} onChange={setEmpty} />
            <div className="mt-3 flex items-end gap-2">
              <Field label="Nom du signataire">
                <Input value={signerName} onChange={(e) => setSignerName(e.target.value)} />
              </Field>
              <Button variant="ghost" onClick={() => pad.current?.clear()} disabled={empty}>
                Effacer
              </Button>
            </div>
          </div>
        </Card>
        {error && <p className="mt-3 font-semibold text-red-700">{error}</p>}
        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row">
          <Button className="flex-1" icon="back" onClick={() => setStep('form')}>
            Modifier la fiche
          </Button>
          <Button
            variant="primary"
            size="lg"
            icon="check"
            className="flex-1"
            disabled={empty}
            onClick={() => {
              if (!signerName.trim()) return setError('Indique le nom de la personne qui signe.')
              const signature = pad.current?.toDataUrl()
              if (!signature) return setError('La signature est vide.')
              store.savePickup(i.id, { ...draft(), signerName: signerName.trim(), signature, signedAt: Date.now() }, priceValue)
              store.notify('Fiche d’enlèvement signée et enregistrée dans le dossier.')
              setError('')
              setStep('done')
            }}
          >
            Valider la signature
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div>
      <PageTitle title="Fiche d'enlèvement" subtitle={`Dossier ${i.ref}${client ? ` · ${fullName(client)}` : ''}`} back={back} />
      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
        Vérifie les infos, puis présente la fiche au client pour qu'il la signe sur ton téléphone.
      </p>

      <Card className="mt-4 space-y-4">
        <Field label="Date et heure de prise en charge">
          <Input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
        </Field>
        <Field label="Adresse d'enlèvement">
          <Textarea rows={2} value={address} onChange={(e) => setAddress(e.target.value)} />
        </Field>
      </Card>

      <Card className="mt-4 space-y-4">
        <p className="font-semibold">Appareil emporté</p>
        <DeviceFields value={device} onChange={setDevice} serialHint="Laisse vide s'il n'est pas lisible : la fiche indiquera « Non connu »." />
        <div>
          <Field label="État apparent">
            <Textarea rows={2} value={condition} onChange={(e) => setCondition(e.target.value)} placeholder="Rayures, chocs, pièces manquantes…" />
          </Field>
          <div className="mt-2 flex flex-wrap gap-2">
            {CONDITION_PRESETS.map((c) => (
              <Chip key={c} onClick={() => setCondition(appendItem(condition, c))}>
                + {c}
              </Chip>
            ))}
          </div>
        </div>
        <div>
          <Field label="Accessoires emportés">
            <Textarea rows={2} value={accessories} onChange={(e) => setAccessories(e.target.value)} placeholder="Cordon, télécommande, tuyaux…" />
          </Field>
          <div className="mt-2 flex flex-wrap gap-2">
            {ACCESSORY_PRESETS.map((a) => (
              <Chip key={a} onClick={() => setAccessories(a === 'Aucun accessoire' ? a : appendItem(accessories.replace('Aucun accessoire', ''), a))}>
                + {a}
              </Chip>
            ))}
          </div>
        </div>
        <Field label="Prix proposé (facultatif)" hint="Imprimé sur la fiche signée. Laisse vide pour ne pas l'afficher au client.">
          <div className="flex items-center gap-2">
            <Input
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              inputMode="decimal"
              autoComplete="off"
              placeholder="Ex. : 120 ou 85,50"
              className="max-w-40 text-right"
            />
            <span className="text-sm font-semibold text-zinc-600 dark:text-zinc-400">{vatShort(data.settings.priceVat)}</span>
          </div>
        </Field>
        <Field label="Nom du signataire" hint="Par défaut le client ; change-le si quelqu'un d'autre signe.">
          <Input value={signerName} onChange={(e) => setSignerName(e.target.value)} />
        </Field>
      </Card>

      {!data.settings.company.name && (
        <p className="mt-3 text-sm text-zinc-500">
          Astuce : renseigne ton entreprise dans les <Link to="/reglages" className="font-semibold underline">Réglages</Link> pour l'en-tête de la fiche.
        </p>
      )}
      {error && <p className="mt-3 font-semibold text-red-700">{error}</p>}

      <Button
        variant="primary"
        size="lg"
        icon="signature"
        className="mt-4 w-full"
        onClick={() => {
          if (!fromLocalInput(at)) return setError('Indique la date de prise en charge.')
          if (!address.trim()) return setError("Indique l'adresse d'enlèvement.")
          if (Number.isNaN(priceValue)) return setError('Le prix proposé n’est pas compris : écris par exemple 120 ou 85,50.')
          setError('')
          setEmpty(true)
          setStep('sign')
          window.scrollTo(0, 0)
        }}
      >
        Présenter au client pour signature
      </Button>
    </div>
  )
}
