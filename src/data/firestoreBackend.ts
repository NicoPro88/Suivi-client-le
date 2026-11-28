import type { Firestore } from 'firebase/firestore'
import {
  Bytes,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromCache,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import type { Client, Intervention, PhotoMeta, Settings } from '../lib/types'
import { withDefaults } from '../lib/defaults'
import type { Backend } from './backend'

/**
 * Données dans Firestore, sous users/{uid}/…
 * Les écritures ne sont pas attendues : le cache local les applique tout de suite,
 * et Firestore les envoie dès que le réseau revient (mode hors ligne).
 */
export function firestoreBackend(db: Firestore, uid: string, onWriteError: (e: Error) => void): Backend {
  const root = `users/${uid}`
  const clients = collection(db, root, 'clients')
  const interventions = collection(db, root, 'interventions')
  const settingsDoc = doc(db, root, 'settings', 'main')
  // Photos : la fiche (légende, vignette) d'un côté, l'image en grand de l'autre,
  // pour que la grille s'affiche vite sans télécharger toutes les images.
  const photos = collection(db, root, 'photos')
  const photoFiles = collection(db, root, 'photoFiles')
  const write = (p: Promise<unknown>) => p.catch((e: Error) => onWriteError(e))
  // Firestore refuse les champs "undefined" : on les retire.
  const clean = <T,>(o: T): T => JSON.parse(JSON.stringify(o))

  return {
    subscribe(onData, onError) {
      const unsubs = [
        onSnapshot(clients, (s) => onData({ clients: s.docs.map((d) => ({ ...(d.data() as Client), id: d.id })) }), onError),
        onSnapshot(
          interventions,
          (s) =>
            onData({
              interventions: s.docs.map((d) => {
                const i = d.data() as Intervention
                return { ...i, id: d.id, log: i.log ?? [], reminders: i.reminders ?? [] }
              }),
            }),
          onError,
        ),
        onSnapshot(settingsDoc, (s) => onData({ settings: withDefaults(s.data() as Partial<Settings> | undefined) }), onError),
      ]
      return () => unsubs.forEach((u) => u())
    },
    saveClient: (c) => void write(setDoc(doc(clients, c.id), clean(c))),
    deleteClient: (id) => void write(deleteDoc(doc(clients, id))),
    saveIntervention: (i) => void write(setDoc(doc(interventions, i.id), clean(i))),
    deleteIntervention: (id) => void write(deleteDoc(doc(interventions, id))),
    saveSettings: (s) => void write(setDoc(settingsDoc, clean(s))),
    newId: () => doc(clients).id,

    watchPhotos(interventionId, onData, onError) {
      return onSnapshot(
        query(photos, where('interventionId', '==', interventionId)),
        (s) => onData(s.docs.map((d) => ({ ...(d.data() as PhotoMeta), id: d.id })).sort((a, b) => a.createdAt - b.createdAt)),
        onError,
      )
    },
    async loadPhoto(id) {
      const ref = doc(photoFiles, id)
      let snap = await getDocFromCache(ref).catch(() => null)
      if (!snap?.exists()) snap = await getDoc(ref).catch(() => null)
      const data = snap?.exists() ? (snap.data().data as Bytes | undefined) : undefined
      return data ? new Blob([data.toUint8Array() as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }) : null
    },
    async addPhoto(meta, full) {
      const bytes = new Uint8Array(await full.arrayBuffer())
      const batch = writeBatch(db)
      batch.set(doc(photoFiles, meta.id), { interventionId: meta.interventionId, data: Bytes.fromUint8Array(bytes) })
      batch.set(doc(photos, meta.id), clean(meta))
      void write(batch.commit())
    },
    updatePhoto: (id, patch) => void write(updateDoc(doc(photos, id), { ...patch })),
    deletePhoto(id) {
      const batch = writeBatch(db)
      batch.delete(doc(photos, id))
      batch.delete(doc(photoFiles, id))
      void write(batch.commit())
    },
    async deletePhotosOf(interventionId) {
      const snap = await getDocs(query(photos, where('interventionId', '==', interventionId)))
      if (snap.empty) return
      const batch = writeBatch(db)
      snap.docs.forEach((d) => {
        batch.delete(d.ref)
        batch.delete(doc(photoFiles, d.id))
      })
      void write(batch.commit())
    },
  }
}
