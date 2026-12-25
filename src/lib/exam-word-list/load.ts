import { createHash } from 'node:crypto'

import type { Payload } from 'payload'

import { withDocumentLock } from '../worter-import/conflict-lock'
import { listWordIdsCache } from './list-word-ids-cache'
import { canonicalJson } from '../worter-import/fingerprint'
import { loadImportedCollection, type CollectionLoadResult } from '../worter-import/update-rules'
import { importedListEntries, type ListEntryRow } from './imported-list'
import { formatListFindings, hasListErrors, type ExamWordList, type ListEntry } from './list-file'

interface StoredWord {
  id: number
  lemma: string
  slug: string
  wordType: string
}

/** A list entry the import could not give one word. */
export interface Unmatched {
  entry: Pick<ListEntry, 'lemma' | 'line' | 'word' | 'wordType'>
  /** The slugs of the words it matched: none for a missing word, several for a doubt the file must settle. */
  words: string[]
}

export interface ListImportResult extends Pick<CollectionLoadResult, 'archived' | 'conflicts' | 'counts'> {
  /** Entries that matched more than one word. */
  ambiguous: Unmatched[]
  matched: number
  /** The missing words: entries that matched none (or not the word they name). */
  missing: Unmatched[]
}

/** Every active, published word with one of these lemmas. Read once: the list is a few thousand entries. */
async function wordsOf(payload: Payload, lemmas: readonly string[]): Promise<Map<string, StoredWord[]>> {
  const { docs } = await payload.find({
    collection: 'words',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    select: { lemma: true, slug: true, wordType: true },
    sort: 'id',
    where: {
      and: [
        { lemma: { in: [...new Set(lemmas)] } },
        { _status: { equals: 'published' } },
        { lifecycleStatus: { equals: 'active' } },
      ],
    },
  })
  const byKey = new Map<string, StoredWord[]>()
  for (const word of docs as unknown as StoredWord[]) {
    const key = `${word.lemma}|${word.wordType}`
    byKey.set(key, [...(byKey.get(key) ?? []), word])
  }
  return byKey
}

/**
 * Brings the exam word list in by the re-import rules (ADR 0001, 0008): each
 * entry matched to a word by lemma and word type, or by the word its line
 * names. A file with errors writes nothing; the words themselves are never
 * written. Two imports at once run one after the other.
 */
export async function loadExamWordList(payload: Payload, list: ExamWordList): Promise<ListImportResult> {
  if (hasListErrors(list)) throw new Error(`The exam word list has errors:\n${formatListFindings(list)}`)
  return withImportLock(payload, () => loadLocked(payload, list, true))
}

/**
 * Brings in the invented example, retiring nothing, unless the database holds
 * entries of another list: then null. Asked under the import's lock, so an
 * import that is running counts as well.
 */
export async function loadExampleList(payload: Payload, list: ExamWordList): Promise<ListImportResult | null> {
  return withImportLock(payload, async () => {
    const { totalDocs } = await payload.count({
      collection: 'exam-list-entries',
      overrideAccess: true,
      where: { and: [{ exam: { equals: 'dtz-b1' } }, { importKey: { not_in: list.entries.map(({ importKey }) => importKey) } }] },
    })
    return totalDocs > 0 ? null : loadLocked(payload, list, false)
  })
}

/** One import of the list at a time. The lock's transaction only holds the lock: every write keeps its own. */
const withImportLock = <T>(payload: Payload, work: () => Promise<T>) =>
  withDocumentLock(payload, 'exam-word-list-import', async () => {
    try {
      return await work()
    } finally {
      // The exam path of this process reads the new list at once; other processes within a minute.
      listWordIdsCache().forget()
    }
  })

async function loadLocked(payload: Payload, list: ExamWordList, archiveMissing: boolean): Promise<ListImportResult> {
  const words = await wordsOf(payload, list.entries.map(({ lemma }) => lemma))
  const ambiguous: Unmatched[] = []
  const missing: Unmatched[] = []
  const rows: ListEntryRow[] = list.entries.map((entry) => {
    const candidates = words.get(entry.importKey) ?? []
    const chosen = entry.word ? candidates.filter(({ slug }) => slug === entry.word) : candidates
    if (chosen.length === 1) return { entry, importKey: entry.importKey, word: chosen[0].id }
    const unmatched = { entry, words: chosen.map(({ slug }) => slug) }
    ;(chosen.length === 0 ? missing : ambiguous).push(unmatched)
    return { entry, importKey: entry.importKey, word: null }
  })

  const version = createHash('sha256').update(canonicalJson(list.entries)).digest('hex').slice(0, 12)
  const { archived, conflicts, counts } = await loadImportedCollection(payload, importedListEntries, rows, {
    archiveMissing,
    exam: 'dtz-b1',
    importKeyIDs: {},
    worterVersion: version,
  })
  return { ambiguous, archived, conflicts, counts, matched: rows.length - ambiguous.length - missing.length, missing }
}

const named = ({ entry }: Unmatched) => `line ${entry.line}: ${entry.lemma} (${entry.wordType})`

/** What the import did, as the command prints it. */
export function formatListImport({ ambiguous, archived, conflicts, counts, matched, missing }: ListImportResult): string {
  const list = (heading: string, lines: string[]) => (lines.length > 0 ? [heading, ...lines.map((line) => `  ${line}`)] : [])
  return [
    `List entries: ${counts.inBundle} in the file, ${matched} matched a word, ${ambiguous.length} matched more than one, ` +
      `${missing.length} missing words.`,
    `Stored: ${counts.created} created, ${counts.updated} updated, ${counts.untouched} untouched, ${archived.length} retired, ` +
      `${counts.conflicts} import conflicts.`,
    ...list(
      'Matched more than one word: name the one meant in the field "word" of its line:',
      ambiguous.map((unmatched) => `${named(unmatched)}: ${unmatched.words.join(', ')}`),
    ),
    ...list(
      'Missing words: no active word has the lemma and word type of these entries:',
      missing.map((unmatched) =>
        unmatched.entry.word
          ? `${named(unmatched)}: "${unmatched.entry.word}" is no active word with this lemma and word type`
          : named(unmatched),
      ),
    ),
    ...list(
      'Edited in Vashabid, and the file brings other values: kept as they are. Settle each import conflict in the admin area:',
      conflicts.map(({ importKey, title }) => `${importKey} (${title})`),
    ),
    ...list(
      'Retired, because they are no longer in the file:',
      archived.map(({ importKey, title }) => `${importKey} (${title})`),
    ),
  ].join('\n')
}
