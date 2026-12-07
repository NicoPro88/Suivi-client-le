import { useState } from 'react'
import { Link } from 'react-router'
import { useStore } from '../data/store'
import { formatShortDay } from '../lib/dates'
import { pickupPdf, workshopPdf } from '../lib/documents'
import { pdfDate, pdfDateTime } from '../lib/pdfDates'
import { formatEuros } from '../lib/price'
import { elapsedLabel, LEVEL_LABELS, START_LABELS, THRESHOLD_NAMES, trackingInfo } from '../lib/tracking'
import type { Client, Intervention } from '../lib/types'
import { hasDevice } from './DeviceFields'
import { Icon } from './Icon'
import { PdfActions } from './PdfActions'
import { UrgencyBadge } from './UrgencyBadge'
import { Button, Card, LinkButton, Section } from './ui'

/** Suivi du délai : départ, temps écoulé, niveau d'urgence et prochain seuil. */
export function TrackingCard({ i }: { i: Intervention }) {
  const store = useStore()
  const { settings } = store.data
  const info = trackingInfo(i, settings, store.now)
  const stopStatus = settings.statuses.find((s) => s.id === i.status)
  const received = i.receivedAt ? (
    <p className="text-sm text-zinc-600 dark:text-zinc-400">Reçu à l'atelier le {pdfDate(i.receivedAt)}.</p>
  ) : (
    !info.stopped && (
      <Button size="sm" icon="box" onClick={() => store.markReceived(i.id)}>
        Appareil reçu à l'atelier
      </Button>
    )
  )

  let body
  if (info.stopped) {
    body = <p className="text-sm text-zinc-600 dark:text-zinc-400">Suivi arrêté : le dossier est au statut « {stopStatus?.label ?? i.status} ». Les rappels à venir sont annulés.</p>
  } else if (!info.start) {
    body = (
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Le compteur démarre au premier RDV chez le client, à l'enlèvement ou à la réception de l'appareil à l'atelier.
      </p>
    )
  } else {
    const future = info.start.at > store.now
    body = (
      <>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xl font-bold">{future ? 'Pas encore démarré' : elapsedLabel(info.elapsedDays)}</span>
          <UrgencyBadge level={info.level} />
        </div>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {future ? 'Départ prévu' : 'Départ'} : {START_LABELS[info.start.source]}, le {pdfDateTime(info.start.at)}
        </p>
        <ol className="mt-1 grid grid-cols-3 gap-2">
          {info.thresholds.map((th) => (
            <li
              key={th.key}
              className={`rounded-xl px-2 py-1.5 text-center ring-1 ${
                th.reached && info.running
                  ? th.key === 'reminder'
                    ? 'bg-amber-50 ring-amber-300 dark:bg-amber-950 dark:ring-amber-800'
                    : 'bg-red-50 ring-red-300 dark:bg-red-950 dark:ring-red-800'
                  : 'ring-zinc-200 dark:ring-zinc-700'
              }`}
            >
              <div className="text-[11px] font-semibold text-zinc-500">{THRESHOLD_NAMES[th.key]}</div>
              <div className="text-sm font-bold">{formatShortDay(th.at)}</div>
            </li>
          ))}
        </ol>
        {info.next && !future && (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Prochain seuil : <strong>{LEVEL_LABELS[info.next.key]}</strong> le {pdfDate(info.next.at)}.
          </p>
        )}
        {settings.calendarEnabled && info.next && (
          <p className="text-xs text-zinc-500">Une notification t'attend dans ton agenda Google à chaque seuil.</p>
        )}
      </>
    )
  }

  return (
    <Section title="Suivi du délai">
      <Card className="space-y-2.5">
        {body}
        {received}
      </Card>
    </Section>
  )
}

/** Appareil : type, marque, modèle, numéro de série (copiable pour commander une pièce). */
export function DeviceCard({ i }: { i: Intervention }) {
  const { notify } = useStore()
  const d = i.device
  if (!hasDevice(d)) {
    return (
      <Section title="Appareil">
        <Card className="flex items-center justify-between gap-3">
          <p className="text-sm text-zinc-500">Aucun appareil renseigné.</p>
          <LinkButton to={`/interventions/${i.id}/modifier`} size="sm" icon="plus">
            Ajouter
          </LinkButton>
        </Card>
      </Section>
    )
  }
  const copy = (label: string, v: string) =>
    void navigator.clipboard?.writeText(v).then(
      () => notify(`${label} copié.`),
      () => notify('Copie impossible sur cet appareil.', 'error'),
    )
  const rows: [string, string | undefined, boolean][] = [
    ['Type', d!.type, false],
    ['Marque', d!.brand, false],
    ['Modèle', d!.model, true],
    ['N° de série', d!.serial, true],
  ]
  return (
    <Section title="Appareil" action={<Link to={`/interventions/${i.id}/modifier`} className="text-sm font-semibold text-brand-700 dark:text-brand-300">Modifier</Link>}>
      <Card className="grid grid-cols-2 gap-x-4 gap-y-2">
        {rows.map(([label, v, copyable]) => (
          <div key={label} className="min-w-0">
            <div className="text-xs text-zinc-500">{label}</div>
            {v ? (
              copyable ? (
                <button type="button" onClick={() => copy(label, v)} className="max-w-full truncate text-left font-mono font-semibold" title="Copier">
                  {v}
                </button>
              ) : (
                <div className="truncate font-semibold">{v}</div>
              )
            ) : (
              <div className="text-zinc-400">–</div>
            )}
          </div>
        ))}
      </Card>
    </Section>
  )
}

/** Prix proposé au client : mémo visible seulement dans l'appli. */
export function PriceCard({ i }: { i: Intervention }) {
  const edit = `/interventions/${i.id}/modifier`
  return (
    <Section title="Prix proposé" action={i.price != null && <Link to={edit} className="text-sm font-semibold text-brand-700 dark:text-brand-300">Modifier</Link>}>
      {i.price != null ? (
        <Card>
          <p className="text-xl font-bold">{formatEuros(i.price)}</p>
          <p className="mt-1 text-xs text-zinc-500">Mémo pour toi : n'apparaît sur aucune fiche.</p>
        </Card>
      ) : (
        <Card className="flex items-center justify-between gap-3">
          <p className="text-sm text-zinc-500">Aucun prix proposé au client.</p>
          <LinkButton to={edit} size="sm" icon="plus">
            Ajouter
          </LinkButton>
        </Card>
      )}
    </Section>
  )
}

/** Fiches PDF du dossier : fiche atelier et fiche d'enlèvement signée. */
export function DocumentsCard({ i, client }: { i: Intervention; client?: Client }) {
  const store = useStore()
  const [showPickup, setShowPickup] = useState(false)
  const signature = store.data.settings.signature?.trim()
  // La fiche atelier se régénère si le dossier, le client ou l'en-tête changent.
  const version = `${i.updatedAt}-${client?.updatedAt ?? 0}-${JSON.stringify(store.data.settings.company)}`
  return (
    <Section title="Fiches">
      <Card className="space-y-4">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300">
            <Icon name="box" />
          </span>
          <div className="min-w-0 flex-1 space-y-2">
            <div>
              <p className="font-semibold">Fiche atelier</p>
              <p className="text-sm text-zinc-500">À imprimer et fixer sur le bac de pièces : numéro de dossier en gros et QR code.</p>
            </div>
            <PdfActions version={version} make={() => workshopPdf(i, client, store.data.settings)} />
          </div>
        </div>
        <div className="flex items-start gap-3 border-t border-zinc-100 pt-4 dark:border-zinc-800">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300">
            <Icon name="truck" />
          </span>
          <div className="min-w-0 flex-1 space-y-2">
            <div>
              <p className="font-semibold">Fiche d'enlèvement</p>
              {i.pickup ? (
                <p className="text-sm text-green-700 dark:text-green-400">
                  Signée par {i.pickup.signerName} le {pdfDateTime(i.pickup.signedAt)}.
                </p>
              ) : (
                <p className="text-sm text-zinc-500">Quand tu emportes l'appareil : le client signe sur ton téléphone et reçoit son exemplaire.</p>
              )}
            </div>
            {i.pickup ? (
              <div className="space-y-2">
                {showPickup ? (
                  <PdfActions
                    auto
                    version={String(i.pickup.signedAt)}
                    make={() => pickupPdf(i, i.pickup!)}
                    shareLabel="Envoyer au client"
                    shareText={`Bonjour, voici votre fiche d'enlèvement signée (dossier ${i.ref}).${signature ? ` ${signature}` : ''}`}
                  />
                ) : (
                  <Button variant="primary" size="sm" icon="note" onClick={() => setShowPickup(true)}>
                    Fiche signée (PDF)
                  </Button>
                )}
                <Link to={`/interventions/${i.id}/enlevement`} className="block text-sm font-semibold text-brand-700 dark:text-brand-300">
                  Voir le détail
                </Link>
              </div>
            ) : (
              <LinkButton to={`/interventions/${i.id}/enlevement`} variant="primary" size="sm" icon="signature">
                Préparer et faire signer
              </LinkButton>
            )}
          </div>
        </div>
      </Card>
    </Section>
  )
}
