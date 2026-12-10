import { DatabaseSync } from 'node:sqlite'

import { cefrLevels, type CefrLevel } from '@/lib/content/cefr'
import type { ImportedCollection } from './imported-collection'

/** What a graded-input source offers: Wörter's kinds, in Wörter's order per link. */
export const gradedInputKinds = ['video', 'audio', 'podcast', 'text'] as const
/** Whether the source has a transcript: full, subtitles on screen, for paying members only, or none. */
export const gradedInputTranscripts = ['full', 'subtitles', 'paid', 'none'] as const
/** Who rates the source's CEFR range: the publisher, or Wörter's estimate. */
export const gradedInputLevelBy = ['publisher', 'estimate'] as const
/** Whether the source needs an account. */
export const gradedInputAccounts = ['none', 'optional'] as const
/** Whether the source still grows (active) or is finished (complete). */
export const gradedInputMaintained = ['active', 'complete'] as const

export type GradedInputKind = (typeof gradedInputKinds)[number]
export type GradedInputTranscript = (typeof gradedInputTranscripts)[number]
export type GradedInputLevelBy = (typeof gradedInputLevelBy)[number]
export type GradedInputAccount = (typeof gradedInputAccounts)[number]
export type GradedInputMaintained = (typeof gradedInputMaintained)[number]

/**
 * A graded-input link as the Wörter import writes it (#34): a free source of
 * graded news, videos, podcasts or readers, with the batch it fits from.
 */
export interface PreparedGradedInputLink {
  account: GradedInputAccount
  cefrMax: CefrLevel
  cefrMin: CefrLevel
  /** The day Wörter last checked the link (`YYYY-MM-DD`). */
  checkedDate: string
  description: string
  free: boolean
  /** The batch from which a learner can follow the source. */
  fromBatch: number
  /** Wörter's text id of the link: its identity across imports. */
  importKey: string
  kinds: GradedInputKind[]
  levelBy: GradedInputLevelBy
  licenseNote: string
  maintained: GradedInputMaintained
  name: string
  /** Position in Wörter's list. */
  order: number
  publisher: string
  termsUrl: null | string
  transcript: GradedInputTranscript
  /** The batch after which the source gets too easy; none for the hardest sources. */
  untilBatch: null | number
  url: string
}

interface InputLinkRow {
  account: string
  cefr_max: string
  cefr_min: string
  checked: string
  description: string
  free: number
  from_batch: number
  id: string
  kind: string
  level_by: string
  license_note: string
  maintained: string
  name: string
  publisher: string
  sort: number
  terms_url: null | string
  transcript: string
  until_batch: null | number
  url: string
}

/** One of Wörter's values from a known set; an unknown one stops prepare. */
function known<T extends string>(values: readonly T[], value: string, what: string, row: InputLinkRow): T {
  const trimmed = value.trim()
  if (!(values as readonly string[]).includes(trimmed)) {
    throw new Error(`Unknown Wörter graded-input ${what} "${trimmed}" for ${row.id}`)
  }
  return trimmed as T
}

function cleanText(value: null | string): null | string {
  const trimmed = value?.trim() ?? ''
  return trimmed.length > 0 ? trimmed : null
}

/**
 * prepare: Wörter's `input_links` → graded-input links, in Wörter's order.
 * Every link, also in a subset: they are few and not tied to words.
 */
export function readGradedInputLinks(databasePath: string): PreparedGradedInputLink[] {
  const database = new DatabaseSync(databasePath, { readOnly: true })
  try {
    const rows = database.prepare('SELECT * FROM input_links ORDER BY sort, id').all() as unknown as InputLinkRow[]
    return rows.map((row) => ({
      account: known(gradedInputAccounts, row.account, 'account', row),
      cefrMax: known(cefrLevels, row.cefr_max, 'CEFR level', row),
      cefrMin: known(cefrLevels, row.cefr_min, 'CEFR level', row),
      checkedDate: row.checked.trim(),
      description: row.description.trim(),
      free: row.free === 1,
      fromBatch: row.from_batch,
      importKey: row.id.trim(),
      kinds: [
        ...new Set(
          row.kind
            .split(',')
            .filter((kind) => kind.trim() !== '')
            .map((kind) => known(gradedInputKinds, kind, 'kind', row)),
        ),
      ],
      levelBy: known(gradedInputLevelBy, row.level_by, 'level by', row),
      licenseNote: row.license_note.trim(),
      maintained: known(gradedInputMaintained, row.maintained, 'maintained', row),
      name: row.name.trim(),
      order: row.sort,
      publisher: row.publisher.trim(),
      termsUrl: cleanText(row.terms_url),
      transcript: known(gradedInputTranscripts, row.transcript, 'transcript', row),
      untilBatch: row.until_batch,
      url: row.url.trim(),
    }))
  } finally {
    database.close()
  }
}

type Data = Record<string, unknown>

/** The checked date is stored at noon UTC, so it reads as the same day in every time zone (as news dates). */
function toDateValue(date: string): string {
  return `${date}T12:00:00.000Z`
}

/** The day of a stored date, as prepare writes it. */
function dayOf(value: unknown): null | string {
  return typeof value === 'string' && value.length >= 10 ? value.slice(0, 10) : null
}

/** A link's imported fields, as the import writes them (create and update). */
function importedLinkFields(link: PreparedGradedInputLink) {
  return {
    account: link.account,
    batches: { from: link.fromBatch, until: link.untilBatch },
    cefr: { max: link.cefrMax, min: link.cefrMin },
    checkedDate: toDateValue(link.checkedDate),
    description: link.description,
    free: link.free,
    kinds: link.kinds,
    levelBy: link.levelBy,
    licenseNote: link.licenseNote,
    maintained: link.maintained,
    name: link.name,
    order: link.order,
    publisher: link.publisher,
    termsUrl: link.termsUrl,
    transcript: link.transcript,
    url: link.url,
  }
}

/** Graded-input links take part in re-imports by Wörter's text id. */
export const importedGradedInputLinks: ImportedCollection<PreparedGradedInputLink> = {
  collection: 'graded-input-links',
  // Published as reviewed (ADR 0005).
  createData: (link) => ({
    ...importedLinkFields(link),
    _status: 'published',
    importKey: link.importKey,
    lifecycleStatus: 'active',
  }),
  importedValues: (source: Data) => {
    const batches = (source.batches as Data | null | undefined) ?? {}
    const cefr = (source.cefr as Data | null | undefined) ?? {}
    return {
      account: source.account ?? null,
      cefrMax: cefr.max ?? null,
      cefrMin: cefr.min ?? null,
      checkedDate: dayOf(source.checkedDate),
      description: source.description ?? null,
      free: source.free ?? null,
      fromBatch: batches.from ?? null,
      kinds: Array.isArray(source.kinds) ? source.kinds.map(String) : [],
      levelBy: source.levelBy ?? null,
      licenseNote: source.licenseNote ?? null,
      maintained: source.maintained ?? null,
      name: source.name ?? null,
      order: source.order ?? null,
      publisher: source.publisher ?? null,
      termsUrl: source.termsUrl ?? null,
      transcript: source.transcript ?? null,
      untilBatch: batches.until ?? null,
      url: source.url ?? null,
    }
  },
  title: (doc) => String(doc.name ?? ''),
  updateData: importedLinkFields,
}
