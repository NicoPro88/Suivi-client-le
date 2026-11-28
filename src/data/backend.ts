import type { AppData, Client, Intervention, PhotoMeta, Settings } from '../lib/types'

/** Où sont rangées les données : Firebase (réel) ou le navigateur (démo). */
export interface Backend {
  /** Appelé à chaque changement (y compris hors ligne, immédiatement). */
  subscribe(onData: (data: Partial<AppData>) => void, onError: (e: Error) => void): () => void
  saveClient(c: Client): void
  deleteClient(id: string): void
  saveIntervention(i: Intervention): void
  deleteIntervention(id: string): void
  saveSettings(s: Settings): void
  newId(): string

  // --- photos (chargées seulement à l'ouverture d'une intervention) ---
  watchPhotos(interventionId: string, onData: (photos: PhotoMeta[]) => void, onError: (e: Error) => void): () => void
  /** Image en grand, ou null si elle n'est pas disponible (hors ligne et jamais ouverte sur cet appareil). */
  loadPhoto(id: string): Promise<Blob | null>
  addPhoto(meta: PhotoMeta, full: Blob): Promise<void>
  updatePhoto(id: string, patch: Pick<PhotoMeta, 'caption'>): void
  deletePhoto(id: string): void
  deletePhotosOf(interventionId: string): Promise<void>
}
