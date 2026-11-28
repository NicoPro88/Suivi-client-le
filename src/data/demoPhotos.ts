import type { PhotoMeta } from '../lib/types'

/**
 * Photos du mode démo, gardées dans le navigateur (IndexedDB).
 * Si IndexedDB est indisponible (navigation privée), elles restent en mémoire.
 */
interface Stored {
  meta: PhotoMeta
  full: Blob
}

const DB = 'fil-rouge-demo-photos'
const STORE = 'photos'

let dbPromise: Promise<IDBDatabase | null> | null = null
const memory = new Map<string, Stored>()

function open(): Promise<IDBDatabase | null> {
  dbPromise ??= new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return dbPromise
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  return open().then(
    (db) =>
      new Promise<T | undefined>((resolve) => {
        if (!db) return resolve(undefined)
        try {
          const req = fn(db.transaction(STORE, mode).objectStore(STORE))
          req.onsuccess = () => resolve(req.result)
          req.onerror = () => resolve(undefined)
        } catch {
          resolve(undefined)
        }
      }),
  )
}

export async function demoAllPhotos(): Promise<Stored[]> {
  const all = (await run<Stored[]>('readonly', (s) => s.getAll())) ?? []
  const byId = new Map(all.map((x) => [x.meta.id, x]))
  memory.forEach((v, k) => byId.set(k, v))
  return [...byId.values()]
}

export async function demoPutPhoto(item: Stored) {
  memory.set(item.meta.id, item)
  await run('readwrite', (s) => s.put(item, item.meta.id))
}

export async function demoDeletePhoto(id: string) {
  memory.delete(id)
  await run('readwrite', (s) => s.delete(id))
}

export async function demoClearPhotos() {
  memory.clear()
  await run('readwrite', (s) => s.clear())
}
