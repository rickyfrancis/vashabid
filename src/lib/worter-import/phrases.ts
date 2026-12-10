import { DatabaseSync } from 'node:sqlite'
import type { Payload } from 'payload'

import { wordUsageLabels, type WordUsageLabel } from '@/features/words/constants'
import { exampleKindOfSource, type ExampleKind } from './examples'
import type { PreparedWord } from './bundle'
import type { ImportedCollection, ImportReferences } from './imported-collection'

/** Wörter's phrase types, in Vashabid's kebab-case. */
export const phraseTypes = [
  'expression',
  'fixed-phrase',
  'idiom',
  'proverb',
  'greeting',
  'saying',
  'phrase',
] as const

export type PhraseType = (typeof phraseTypes)[number]

/** The phrase types as the admin shows them. */
export const phraseTypeNames: Record<PhraseType, string> = {
  expression: 'Expression',
  'fixed-phrase': 'Fixed phrase',
  greeting: 'Greeting',
  idiom: 'Idiom',
  phrase: 'Phrase',
  proverb: 'Proverb',
  saying: 'Saying',
}

/** How Wörter matched the phrase in its corpora (a measured figure). */
export const phraseMatches = ['sequence', 'tight', 'window'] as const

export type PhraseMatch = (typeof phraseMatches)[number]

/** A phrase's measured figures (read-only in the admin). */
export interface PreparedPhraseMeasures {
  /** Occurrences in the Leipzig news corpus. */
  leipzigFrequency: number
  /** The unit Wörter counted in the news (`tut mir leid`), where it differs. */
  leipzigUnit: null | string
  match: PhraseMatch
  /** Wörter's frequency rank: 0 is the most frequent phrase. */
  sort: number
  /** Tatoeba sentences containing the phrase. */
  tatoebaCount: number
}

/** The phrase's example: one sentence with its English. */
export interface PreparedPhraseExample {
  englishTranslation: null | string
  germanSentence: string
  /** From Wörter's source, as examples map it; the source itself is not kept. */
  kind: ExampleKind
  /** The sentence's id at its source (a Tatoeba sentence id). */
  sourceId: null | number
}

/** A word the phrase contains, by the word's import key. */
export interface PreparedPhraseWord {
  /** The word Wörter files the phrase under. */
  headword: boolean
  word: string
}

/**
 * A phrase as the Wörter import writes it (#26): an idiom, fixed phrase,
 * proverb and the like, keyed by its text.
 */
export interface PreparedPhrase {
  englishTerms: string[]
  example: null | PreparedPhraseExample
  germanNote: null | string
  /** The phrase text: its identity across imports. */
  importKey: string
  measures: PreparedPhraseMeasures
  phrase: string
  slug: string
  /** Wörter's main type. */
  type: PhraseType
  /** Every type Wörter gives it, main type first. */
  types: PhraseType[]
  usageLabels: WordUsageLabel[]
  variants: string[]
  /** In the words' rank order. Load links the words it holds and leaves the others out. */
  words: PreparedPhraseWord[]
}

/**
 * The columns prepare reads from Wörter's `phrases`. Left out: `id` (the
 * phrase text is the import key) and `sources` (the dictionaries Wörter
 * took the phrase from; nothing shows them).
 */
interface PhraseRow {
  english: string
  example_de: null | string
  example_en: null | string
  example_id: null | number
  example_source: null | string
  id: number
  leipzig_freq: number
  leipzig_unit: null | string
  match: string
  note_de: null | string
  phrase: string
  sort: number
  tatoeba_count: number
  type: string
  types: string
  usage: string
  variants: string
}

interface PhraseWordRow {
  headword: number
  phrase_id: number
  word_id: number
}

function cleanText(value: null | string | undefined): null | string {
  const trimmed = value?.trim() ?? ''
  return trimmed.length > 0 ? trimmed : null
}

function jsonStrings(value: string, what: string, phrase: string): string[] {
  const parsed: unknown = value.trim() === '' ? [] : JSON.parse(value)
  if (!Array.isArray(parsed) || parsed.some((entry) => typeof entry !== 'string')) {
    throw new Error(`Wörter ${what} of the phrase "${phrase}" is not a list of strings`)
  }
  const cleaned = (parsed as string[]).map((entry) => entry.trim()).filter((entry) => entry.length > 0)
  return [...new Set(cleaned)]
}

function toPhraseType(value: string, phrase: string): PhraseType {
  const type = value.trim().replace(/_/g, '-')
  if (!(phraseTypes as readonly string[]).includes(type)) {
    throw new Error(`Unknown Wörter phrase type "${value}" for the phrase "${phrase}"`)
  }
  return type as PhraseType
}

function toMatch(value: string, phrase: string): PhraseMatch {
  if (!(phraseMatches as readonly string[]).includes(value)) {
    throw new Error(`Unknown Wörter phrase match "${value}" for the phrase "${phrase}"`)
  }
  return value as PhraseMatch
}

function toUsageLabels(value: string, phrase: string): WordUsageLabel[] {
  return jsonStrings(value, 'usage labels', phrase).map((label) => {
    const kebabLabel = label.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    if (!(wordUsageLabels as readonly string[]).includes(kebabLabel)) {
      throw new Error(`Unknown Wörter usage label "${label}" for the phrase "${phrase}"`)
    }
    return kebabLabel as WordUsageLabel
  })
}

function toExample(row: PhraseRow, phrase: string): null | PreparedPhraseExample {
  const germanSentence = cleanText(row.example_de)
  if (!germanSentence) return null
  return {
    englishTranslation: cleanText(row.example_en),
    germanSentence,
    kind: exampleKindOfSource(row.example_source ?? '', `the example of the phrase "${phrase}"`),
    sourceId: row.example_id ?? null,
  }
}

const MAX_SLUG_LENGTH = 80

/**
 * A phrase's slug: German letters spelt out (as words' slugs), other accents
 * dropped (*Crème fraîche* → `creme-fraiche`), cut at a hyphen past 80
 * characters.
 */
export function phraseSlug(phrase: string): string {
  const slug = phrase
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/Ä/g, 'Ae')
    .replace(/Ö/g, 'Oe')
    .replace(/Ü/g, 'Ue')
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  if (slug.length <= MAX_SLUG_LENGTH) return slug || 'phrase'
  const cut = slug.slice(0, MAX_SLUG_LENGTH + 1)
  const lastHyphen = cut.lastIndexOf('-')
  return (lastHyphen > 0 ? cut.slice(0, lastHyphen) : slug.slice(0, MAX_SLUG_LENGTH)).replace(/-+$/g, '')
}

/** Phrases come most frequent first: the first of two with one slug keeps it, the next gets `-2`. */
function assignSlugs(phrases: PreparedPhrase[]): void {
  const taken = new Set<string>()
  for (const phrase of phrases) {
    let slug = phrase.slug
    for (let n = 2; taken.has(slug); n++) slug = `${phrase.slug}-${n}`
    taken.add(slug)
    phrase.slug = slug
  }
}

/** A stored phrase as the load reads it to keep slugs unique. */
export interface StoredPhraseSlug {
  importKey?: null | string
  slug?: null | string
}

/**
 * The bundle's phrases with slugs free in the database: a phrase the
 * database doesn't hold yet (a new import key) keeps the slug prepare gave
 * it unless a stored phrase (an archived one too: it keeps its page, ADR
 * 0001) or an earlier new phrase has it; then it gets the first free `-n`.
 * A stored phrase's slug never changes: the import doesn't write slugs on
 * update.
 */
export function withFreeSlugs(
  phrases: readonly PreparedPhrase[],
  stored: readonly StoredPhraseSlug[],
): PreparedPhrase[] {
  const storedKeys = new Set(stored.flatMap((doc) => (doc.importKey ? [doc.importKey] : [])))
  const taken = new Set(stored.flatMap((doc) => (doc.slug ? [doc.slug] : [])))
  const fresh = phrases.filter((phrase) => !storedKeys.has(phrase.importKey))
  const planned = new Set(fresh.map((phrase) => phrase.slug))
  const resolved = new Map<string, string>()
  for (const phrase of fresh) {
    planned.delete(phrase.slug)
    let slug = phrase.slug
    if (taken.has(slug)) {
      const base = phraseSlug(phrase.phrase)
      slug = base
      for (let n = 2; taken.has(slug) || planned.has(slug); n++) slug = `${base}-${n}`
    }
    taken.add(slug)
    if (slug !== phrase.slug) resolved.set(phrase.importKey, slug)
  }
  return phrases.map((phrase) => {
    const slug = resolved.get(phrase.importKey)
    return slug ? { ...phrase, slug } : phrase
  })
}

/** Every stored phrase's import key and slug, in one read. */
export async function storedPhraseSlugs(payload: Payload): Promise<StoredPhraseSlug[]> {
  const result = await payload.find({
    collection: 'phrases',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    select: { importKey: true, slug: true },
  })
  return result.docs as StoredPhraseSlug[]
}

/**
 * prepare: Wörter's `phrases` and `phrase_words` → every phrase, most
 * frequent first (Wörter's `sort`), with its words by import key. Opens the
 * database read-only. A duplicate phrase text, an unknown type, match or
 * usage label, or a word Wörter does not have stops prepare.
 */
export function readPhrases(
  databasePath: string,
  wordsByWorterID: ReadonlyMap<number, Pick<PreparedWord, 'importKey' | 'rank'>>,
): PreparedPhrase[] {
  const database = new DatabaseSync(databasePath, { readOnly: true })
  try {
    const rows = database
      .prepare(
        `SELECT id, sort, phrase, variants, english, note_de, type, types, tatoeba_count, leipzig_freq,
                leipzig_unit, match, example_source, example_id, example_de, example_en, usage
         FROM phrases ORDER BY sort, id`,
      )
      .all() as unknown as PhraseRow[]
    const phraseWords = database
      .prepare('SELECT phrase_id, word_id, headword FROM phrase_words')
      .all() as unknown as PhraseWordRow[]

    const wordsByPhrase = new Map<number, PhraseWordRow[]>()
    for (const row of phraseWords) {
      wordsByPhrase.set(row.phrase_id, [...(wordsByPhrase.get(row.phrase_id) ?? []), row])
    }

    const taken = new Set<string>()
    const phrases = rows.map((row): PreparedPhrase => {
      const phrase = cleanText(row.phrase)
      if (!phrase) throw new Error(`The phrase ${row.id} has no text`)
      if (taken.has(phrase)) throw new Error(`Wörter has the phrase "${phrase}" twice`)
      taken.add(phrase)
      const type = toPhraseType(row.type, phrase)
      const types = jsonStrings(row.types, 'types', phrase).map((value) => toPhraseType(value, phrase))
      const words = (wordsByPhrase.get(row.id) ?? [])
        .map((phraseWord) => {
          const word = wordsByWorterID.get(phraseWord.word_id)
          if (!word) throw new Error(`The phrase "${phrase}" names the word ${phraseWord.word_id}, which Wörter does not have`)
          return { headword: phraseWord.headword === 1, rank: word.rank, word: word.importKey }
        })
        .sort((a, b) => a.rank - b.rank)
        .map(({ headword, word }) => ({ headword, word }))
      return {
        englishTerms: jsonStrings(row.english, 'English', phrase),
        example: toExample(row, phrase),
        germanNote: cleanText(row.note_de),
        importKey: phrase,
        measures: {
          leipzigFrequency: row.leipzig_freq,
          leipzigUnit: cleanText(row.leipzig_unit),
          match: toMatch(row.match, phrase),
          sort: row.sort,
          tatoebaCount: row.tatoeba_count,
        },
        phrase,
        slug: phraseSlug(phrase),
        type,
        // Main type first, then the others in Wörter's order.
        types: [type, ...types.filter((value) => value !== type)],
        usageLabels: [...new Set(toUsageLabels(row.usage, phrase))],
        variants: jsonStrings(row.variants, 'variants', phrase),
        words,
      }
    })
    assignSlugs(phrases)
    return phrases
  } finally {
    database.close()
  }
}

/**
 * The phrases a bundle holds: those whose words it all holds (every phrase
 * when it holds every word), and the extra phrases named (the seed fixture's
 * *es tut mir leid*), in Wörter's order. An extra phrase Wörter does not
 * have stops prepare.
 */
export function selectPhrases(
  phrases: readonly PreparedPhrase[],
  words: readonly Pick<PreparedWord, 'importKey'>[],
  extraPhrases: readonly string[] = [],
): PreparedPhrase[] {
  for (const extra of extraPhrases) {
    if (!phrases.some((phrase) => phrase.importKey === extra)) {
      throw new Error(`Extra phrase "${extra}" is not in the Wörter database`)
    }
  }
  const held = new Set(words.map((word) => word.importKey))
  return phrases.filter(
    (phrase) => extraPhrases.includes(phrase.importKey) || phrase.words.every(({ word }) => held.has(word)),
  )
}

type Data = Record<string, unknown>

function relationshipID(value: unknown): unknown {
  return value !== null && typeof value === 'object' ? (value as { id?: unknown }).id : value
}

/**
 * The words load writes: each import key resolved to the stored word's id,
 * from the words loaded before. A word the bundle does not hold (a subset)
 * is left out.
 */
function storedPhraseWords(words: readonly PreparedPhraseWord[], references: ImportReferences) {
  return words.flatMap(({ headword, word }) => {
    const id = references.words?.get(word)
    return id === undefined ? [] : [{ headword, word: id }]
  })
}

/** A phrase's imported fields, as the import writes them (create and update). */
function importedPhraseFields(phrase: PreparedPhrase, references: ImportReferences) {
  return {
    english: { terms: phrase.englishTerms.map((term) => ({ term })) },
    example: {
      englishTranslation: phrase.example?.englishTranslation ?? null,
      germanSentence: phrase.example?.germanSentence ?? null,
      kind: phrase.example?.kind ?? null,
      sourceId: phrase.example?.sourceId ?? null,
    },
    germanNote: phrase.germanNote,
    measures: { ...phrase.measures },
    phrase: phrase.phrase,
    type: phrase.type,
    types: [...phrase.types],
    usageLabels: [...phrase.usageLabels],
    variants: phrase.variants.map((variant) => ({ variant })),
    words: storedPhraseWords(phrase.words, references),
  }
}

function rowsOf(value: unknown): Data[] {
  return Array.isArray(value) ? (value as Data[]) : []
}

/**
 * Phrases take part in re-imports by their text. Their words point at the
 * words loaded before, by stored id. Published as reviewed (ADR 0005).
 */
export const importedPhrases: ImportedCollection<PreparedPhrase> = {
  collection: 'phrases',
  createData: (phrase, references) => ({
    ...importedPhraseFields(phrase, references),
    _status: 'published',
    generateSlug: false,
    importKey: phrase.importKey,
    lifecycleStatus: 'active',
    // Locked once assigned: an update never rewrites it.
    slug: phrase.slug,
  }),
  importedValues: (source: Data) => {
    const english = (source.english as Data | null | undefined) ?? {}
    const example = (source.example as Data | null | undefined) ?? {}
    const measures = (source.measures as Data | null | undefined) ?? {}
    return {
      englishTerms: rowsOf(english.terms).map((row) => String(row.term ?? '')),
      example: {
        englishTranslation: example.englishTranslation ?? null,
        germanSentence: example.germanSentence ?? null,
        kind: example.kind ?? null,
        sourceId: example.sourceId ?? null,
      },
      germanNote: source.germanNote ?? null,
      measures: {
        leipzigFrequency: measures.leipzigFrequency ?? null,
        leipzigUnit: measures.leipzigUnit ?? null,
        match: measures.match ?? null,
        sort: measures.sort ?? null,
        tatoebaCount: measures.tatoebaCount ?? null,
      },
      phrase: source.phrase ?? null,
      type: source.type ?? null,
      types: (source.types as unknown[] | null | undefined) ?? [],
      usageLabels: (source.usageLabels as unknown[] | null | undefined) ?? [],
      variants: rowsOf(source.variants).map((row) => String(row.variant ?? '')),
      words: rowsOf(source.words).map((row) => ({
        headword: row.headword === true,
        word: (relationshipID(row.word) as null | number | undefined) ?? null,
      })),
    }
  },
  title: (doc) => String(doc.phrase ?? ''),
  updateData: importedPhraseFields,
}
