import { countWords, parseLetter, type Letter } from './letter'

/** How long a text that never reached the server stays in this browser. The privacy policy names it. */
export const KEPT_DAYS = 30

/** Revisions by the window that made them: up to which of its numbers. */
export type Revisions = Record<string, number>

/** A letter that the server has not confirmed. */
export interface KeptLetter {
  at: number
  /** The last revision that the server confirmed. */
  base: string
  /** What else of it may have reached the server: the revisions of earlier pages that it goes on from. */
  builtOn: Revisions
  letter: Letter
  revision: string
  task: number
  words: number
}

export interface Place {
  account: number
  /** Of the letter. */
  id: number
  window: string
}

export type FoundLetter = KeptLetter & Place & { /** Whether it outlives the page. */ isStored: boolean }

const REVISION = /^([0-9a-f]{16})-(\d+)$/
const NAME = /^vashabid-letter-(\d+)-(\d+)-([0-9a-f]{16})$/
const nameOf = ({ account, id, window }: Place) => `vashabid-letter-${account}-${id}-${window}`

/** Not `randomUUID`, which a browser only has on a page with HTTPS. */
export const newWindow = () => [...crypto.getRandomValues(new Uint8Array(8))].map((byte) => byte.toString(16).padStart(2, '0')).join('')
export const isAmong = (revisions: Revisions, revision: string): boolean => {
  const [, window, number] = REVISION.exec(revision) ?? []
  return window !== undefined && Object.hasOwn(revisions, window) && Number(number) <= revisions[window]
}
/** With this revision too. */
export const including = (revisions: Revisions, revision: string): Revisions => {
  const [, window, number] = REVISION.exec(revision) ?? []
  return window === undefined ? revisions : { ...revisions, [window]: Math.max(Number(number), revisions[window] ?? 0) }
}

/** What this browser would not store. It stays until the page is left, and whoever leaves is warned. */
const memory: Record<string, string> = {}

function warn(event: BeforeUnloadEvent): void {
  event.preventDefault()
}
function remember(name: string, value: null | string): void {
  if (value === null) delete memory[name]
  else memory[name] = value
  if (Object.keys(memory).length > 0) window.addEventListener('beforeunload', warn)
  else window.removeEventListener('beforeunload', warn)
}

function names(): string[] {
  try {
    return [...new Set([...Object.keys(localStorage), ...Object.keys(memory)])].filter((name) => NAME.test(name))
  } catch {
    return Object.keys(memory)
  }
}

function read(name: string): KeptLetter | null {
  try {
    const kept = JSON.parse(memory[name] ?? localStorage.getItem(name) ?? 'null') as KeptLetter | null
    const letter = parseLetter(kept?.letter)
    if (!kept || !letter || ![kept.base, kept.revision].every((revision) => typeof revision === 'string')) return null
    return Number.isFinite(kept.at) ? { ...kept, builtOn: { ...kept.builtOn }, letter } : null
  } catch {
    return null
  }
}

function remove(name: string): void {
  remember(name, null)
  try {
    localStorage.removeItem(name)
  } catch {}
}

/**
 * Keeps a letter in this browser while the server has not confirmed it: a lost connection, an ended session or a page
 * that is loaded again must not cost a text. Each is kept under its account, its letter and its window, so that nobody
 * else finds it and no window takes away what another one has.
 */
export const letterBackup = {
  /** Removes it, unless that window has written on since. */
  drop(place: Place, revision: string): void {
    const name = nameOf(place)
    if (read(name)?.revision === revision) remove(name)
  },

  /** What is kept for an account of one letter, or of all letters for a task; the latest first. */
  find(account: number, { id, task }: { id?: number; task?: number }): FoundLetter[] {
    return names()
      .flatMap((name) => {
        const [, ofAccount, ofLetter, window] = NAME.exec(name)!
        const kept = Number(ofAccount) === account ? read(name) : null
        return kept ? [{ ...kept, account, id: Number(ofLetter), isStored: !(name in memory), window }] : []
      })
      .filter((kept) => (id === undefined || kept.id === id) && (task === undefined || kept.task === task))
      .sort((a, b) => b.at - a.at)
  },

  /** Removes every text of an account: it signs out, and has been told (#169). */
  dropAccount(account: number): void {
    for (const name of names()) if (Number(NAME.exec(name)![1]) === account) remove(name)
  },

  /** Removes what is too old, or no letter. Every page of the site does this. */
  forgetOld(now = Date.now()): void {
    for (const name of names()) if (now - (read(name)?.at ?? -Infinity) > KEPT_DAYS * 24 * 60 * 60_000) remove(name)
  },

  /** Whether it will still be there when the page is gone. */
  keep(place: Place, kept: Omit<KeptLetter, 'at' | 'words'>): boolean {
    const name = nameOf(place)
    const value = JSON.stringify({ ...kept, at: Date.now(), words: countWords(kept.letter.text) } satisfies KeptLetter)
    try {
      localStorage.setItem(name, value)
      remember(name, null)
      return true
    } catch {
      remember(name, value)
      return false
    }
  },
}
