import type { Letter } from './letter'

/** A letter that is not saved yet, with the revisions its window knows. */
export interface Backup {
  known: string[]
  letter: Letter
}

const nameOf = (id: number) => `vashabid-letter-${id}`

/**
 * Keeps a letter in this browser only while the server doesn't have it: a lost connection, an ended session or a page
 * that is loaded again must not cost a text. The privacy policy names it. A browser may refuse to store anything.
 */
export const letterBackup = {
  drop(id: number): void {
    try {
      localStorage.removeItem(nameOf(id))
    } catch {}
  },
  keep(id: number, backup: Backup): void {
    try {
      localStorage.setItem(nameOf(id), JSON.stringify(backup))
    } catch {}
  },
  read(id: number): Backup | null {
    try {
      return JSON.parse(localStorage.getItem(nameOf(id)) ?? 'null') as Backup | null
    } catch {
      return null
    }
  },
}
