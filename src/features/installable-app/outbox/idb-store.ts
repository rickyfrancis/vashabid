import type { OutboxItem, OutboxKind, OutboxStore } from './outbox'

const DATABASE = 'vashabid-outbox'
/** One store per kind. */
const KINDS: readonly OutboxKind[] = ['text', 'recording']

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => {
      for (const kind of KINDS) request.result.createObjectStore(kind, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

/** The outbox in IndexedDB, which keeps recordings (blobs) and survives a reload and a closed app. */
export function idbStore(): OutboxStore {
  const database = open()
  const store = async (kind: OutboxKind, mode: IDBTransactionMode) => (await database).transaction(kind, mode).objectStore(kind)
  return {
    all: async () => (await Promise.all(KINDS.map(async (kind) => done((await store(kind, 'readonly')).getAll() as IDBRequest<OutboxItem[]>)))).flat(),
    put: async (item) => void (await done((await store(item.kind, 'readwrite')).put(item))),
    remove: async (id) => {
      for (const kind of KINDS) await done((await store(kind, 'readwrite')).delete(id))
    },
  }
}
