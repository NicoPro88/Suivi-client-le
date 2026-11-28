import { useEffect, useRef, useState } from 'react'
import { DEMO_MODE } from '../config'
import { useStore } from '../data/store'
import { canShareFile, openFile, shareFile } from '../lib/documents'
import { formatTime } from '../lib/dates'
import { Button } from './ui'

/**
 * Boutons d'une fiche PDF : générer, ouvrir / imprimer, partager.
 * `version` change quand les données de la fiche changent : il faut alors la régénérer.
 * Avec `auto`, la fiche est préparée dès l'affichage (le partage doit suivre un geste immédiat).
 */
export function PdfActions({
  make,
  version,
  auto = false,
  generateLabel = 'Générer la fiche PDF',
  shareLabel = 'Partager',
  shareText,
}: {
  make: () => Promise<File>
  version: string
  auto?: boolean
  generateLabel?: string
  shareLabel?: string
  shareText?: string
}) {
  const { notify } = useStore()
  const [file, setFile] = useState<{ file: File; at: number; version: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const makeRef = useRef(make)
  makeRef.current = make

  const generate = async () => {
    setBusy(true)
    try {
      setFile({ file: await makeRef.current(), at: Date.now(), version })
    } catch (e) {
      notify(`Fiche PDF impossible à créer : ${(e as Error).message}`, 'error')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (auto) void generate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, version])

  const current = file && file.version === version ? file : null

  if (!current) {
    return (
      <Button variant="primary" size="sm" icon="note" disabled={busy} onClick={() => void generate()}>
        {busy ? 'Préparation…' : file ? 'Régénérer avec les infos à jour' : generateLabel}
      </Button>
    )
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" size="sm" icon="printer" onClick={() => openFile(current.file)}>
          Ouvrir / imprimer
        </Button>
        {canShareFile(current.file) && (
          <Button
            size="sm"
            icon="share"
            onClick={() =>
              void shareFile(current.file, shareText).catch((e: Error) => notify(`Partage impossible : ${e.message}`, 'error'))
            }
          >
            {shareLabel}
          </Button>
        )}
        {!auto && (
          <Button size="sm" variant="ghost" icon="refresh" disabled={busy} onClick={() => void generate()} aria-label="Régénérer la fiche">
            Régénérer
          </Button>
        )}
      </div>
      {!auto && <p className="text-xs text-zinc-500">Fiche préparée à {formatTime(current.at)} avec les infos du dossier.</p>}
      {DEMO_MODE && <p className="text-xs text-zinc-500">Démo en ligne : l'ouverture du PDF peut être bloquée par la page de démo. Dans l'appli, il s'ouvre normalement.</p>}
    </div>
  )
}
