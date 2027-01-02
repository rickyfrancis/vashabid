import type { Word } from '@payload-types'

import { cleanText } from '@/lib/content'
import type {
  CollocationPattern,
  CompoundPosition,
  FamilyRelation,
  WordPartKind,
  WordPartRole,
} from '@/lib/worter-import/word-relations'
import type { WordType } from './constants'
import type { GrammaticalCase } from './forms'
import type { LinkedWord } from './meanings-view-model'

/** A sentence that shows a relation in use, with its English. */
export interface WordDetailRelationExampleViewModel {
  englishTranslation: null | string
  germanSentence: string
}

/** A fixed preposition of an adjective or noun: die Angst vor + Dat. */
export interface WordDetailFixedPrepositionViewModel {
  display: string
  english: null | string
  example: null | WordDetailRelationExampleViewModel
  grammaticalCase: GrammaticalCase | null
  /** How it is used, as Wiktionary writes it: im Einklang mit etwas (#273). */
  pattern: null | string
  preposition: string
}

/** A collocation the word page shows. */
export interface WordDetailCollocationViewModel {
  /** A news sentence links to its article. */
  example: WordDetailRelationExampleViewModel & { link: null | string }
  grammaticalCase: GrammaticalCase | null
  partner: string
  pattern: CollocationPattern
  phrase: null | string
  preposition: null | string
  /** The partner's page, or null for a plain word. */
  slug: null | string
}

export interface WordDetailFamilyMemberViewModel {
  lemma: string
  relation: FamilyRelation
  slug: null | string
  via: null | string
  wordType: WordType
}

export interface WordDetailCompoundViewModel {
  lemma: string
  /** The linking letters after the word (Todesangst: es), null when none. */
  linking: null | string
  /** Where the word stands in the compound, null when unknown. */
  position: CompoundPosition | null
  slug: null | string
  wordType: WordType
}

/** One part of how the word is built, as written in the word (Krank + en + haus) with its lemma (Kranker, Haus). */
export interface WordDetailWordPartViewModel {
  form: null | string
  kind: WordPartKind
  lemma: null | string
  role: WordPartRole
  slug: null | string
}

export interface WordDetailRelationsViewModel {
  collocations: WordDetailCollocationViewModel[]
  /** The collocations shown are weak ones: the word has no others (#230). */
  collocationsLessCertain: boolean
  compounds: WordDetailCompoundViewModel[]
  fixedPrepositions: WordDetailFixedPrepositionViewModel[]
  wordFamily: WordDetailFamilyMemberViewModel[]
  wordParts: WordDetailWordPartViewModel[]
}

type RelationWord = Pick<Word, 'collocations' | 'compounds' | 'fixedPrepositions' | 'wordFamily' | 'wordParts'>

/**
 * The pattern a fixed preposition's note quotes (#273). Every other note is a
 * remark about the source ("seen 3x in Tatoeba"), for editors only.
 */
function notedPattern(note: null | string | undefined): null | string {
  return cleanText(/^Wiktionary \(de\): (.+)$/.exec(note?.trim() ?? '')?.[1])
}

/** A word whose collocations are all weak shows no more than this many of them (#230). */
const MAX_WEAK_COLLOCATIONS = 3
/**
 * The association score a weak collocation needs to be shown (#230). Below it
 * they are often empty light verbs (einen Auspuff haben); from it up most are
 * worth learning (frisches Heu).
 */
const MIN_WEAK_SCORE = 20

/**
 * The collocations the page shows, before hiding: the ones that are not weak.
 * A word with none of those shows its first few weak ones that score well
 * enough, in the stored order, as `lessCertain`. Only the page reads these:
 * review cards take strong collocations alone.
 */
function shownCollocations(word: RelationWord) {
  const rows = (word.collocations ?? []).filter((row) => cleanText(row.partner) !== null)
  const strong = rows.filter((row) => row.weak !== true)
  if (strong.length > 0) return { lessCertain: false, rows: strong }
  const weak = rows
    // Only a row with an example is shown, so only such a row takes one of the places.
    .filter((row) => (row.measures?.score ?? 0) >= MIN_WEAK_SCORE && toExample(row.example) !== null)
    .slice(0, MAX_WEAK_COLLOCATIONS)
  return { lessCertain: weak.length > 0, rows: weak }
}

/** A relation example's list words (import keys), as prepare linked them. */
function exampleWords(example: null | undefined | { words?: unknown }): string[] {
  const words = example?.words
  return Array.isArray(words) ? words.filter((key): key is string => typeof key === 'string') : []
}

/**
 * The import keys "hide vulgar and offensive words" judges on a word's page,
 * each once: the related words the relations name and the list words in
 * their examples.
 */
export function relationHideKeys(word: RelationWord): string[] {
  const examples = [
    ...shownCollocations(word).rows.map((row) => row.example),
    ...(word.fixedPrepositions ?? []).map((row) => row.example),
  ]
  return [...new Set([...relationImportKeys(word), ...examples.flatMap(exampleWords)])]
}

/**
 * What "hide vulgar and offensive words" hides of a word's relations (#24's
 * rule, as for the word's examples): `wordHidden` when the page's word is
 * itself vulgar or offensive; `hiddenWords` the import keys among
 * `relationHideKeys` that are.
 */
export interface RelationHiding {
  hiddenWords: ReadonlySet<string>
  wordHidden: boolean
}

/** The import keys of the list words a word's relations name, each once. */
export function relationImportKeys(word: RelationWord): string[] {
  const keys = [
    ...shownCollocations(word).rows.map((row) => row.partnerWord),
    ...(word.wordFamily ?? []).map((row) => row.memberWord),
    ...(word.compounds ?? []).map((row) => row.compoundWord),
    ...(word.wordParts ?? []).map((row) => row.partWord),
  ]
    .map((key) => cleanText(key))
    .filter((key): key is string => key !== null)
  return [...new Set(keys)]
}

function toExample(example: { englishTranslation?: null | string; germanSentence?: null | string } | null | undefined) {
  const germanSentence = cleanText(example?.germanSentence)
  return germanSentence === null
    ? null
    : { englishTranslation: cleanText(example?.englishTranslation), germanSentence }
}

/**
 * A word's relations for its page: the fixed prepositions, the
 * collocations, the family, the common compounds and how the word is built.
 * A related word links to its page only while it is a published, active list
 * word (`linkedWords` holds only those) and not the word itself.
 */
export function toRelationsViewModel(
  word: RelationWord & Pick<Word, 'id'>,
  linkedWords: readonly LinkedWord[],
  hiding: null | RelationHiding = null,
): WordDetailRelationsViewModel {
  // With the option on: a related word that is vulgar or offensive is left
  // out; an example is hidden as the word's examples are (the page's word or
  // a word in it), and a collocation goes with its example.
  const isHidden = (key: null | string | undefined) => {
    const importKey = cleanText(key)
    return hiding !== null && importKey !== null && hiding.hiddenWords.has(importKey)
  }
  const hidesExample = (example: null | undefined | { words?: unknown }) =>
    hiding !== null && (hiding.wordHidden || exampleWords(example).some(isHidden))

  const slugs = new Map(
    linkedWords
      .filter((linked) => linked.id !== word.id && linked.importKey)
      .map((linked) => [linked.importKey as string, linked.slug]),
  )
  const slugOf = (key: null | string | undefined) => {
    const importKey = cleanText(key)
    return importKey === null ? null : (slugs.get(importKey) ?? null)
  }

  const shown = shownCollocations(word)
  const collocations = shown.rows.flatMap((row) => {
    if (isHidden(row.partnerWord) || hidesExample(row.example)) return []
    const example = toExample(row.example)
    if (!example) return []
    return [
      {
        example: { ...example, link: cleanText(row.example?.link) },
        // The measured case, else the case of Wörter's fixed list (Aufnahme in + Akk).
        grammaticalCase: row.grammaticalCase ?? row.fixedCase ?? null,
        partner: (row.partner ?? '').trim(),
        pattern: row.pattern,
        phrase: cleanText(row.phrase),
        preposition: cleanText(row.preposition),
        slug: slugOf(row.partnerWord),
      },
    ]
  })

  return {
    collocations,
    collocationsLessCertain: shown.lessCertain && collocations.length > 0,
    compounds: (word.compounds ?? []).flatMap((row) => {
      if (isHidden(row.compoundWord)) return []
      const lemma = cleanText(row.lemma)
      if (lemma === null) return []
      return [
        {
          lemma,
          linking: cleanText(row.linking),
          position: row.position ?? null,
          slug: slugOf(row.compoundWord),
          wordType: row.wordType,
        },
      ]
    }),
    fixedPrepositions: (word.fixedPrepositions ?? []).flatMap((row) => {
      const display = cleanText(row.display)
      const preposition = cleanText(row.preposition)
      if (display === null || preposition === null) return []
      return [
        {
          display,
          english: cleanText(row.english),
          // The fixed preposition stays; a hidden example goes.
          example: hidesExample(row.example) ? null : toExample(row.example),
          grammaticalCase: row.grammaticalCase ?? null,
          pattern: notedPattern(row.note),
          preposition,
        },
      ]
    }),
    wordFamily: (word.wordFamily ?? []).flatMap((row) => {
      if (isHidden(row.memberWord)) return []
      const lemma = cleanText(row.lemma)
      if (lemma === null) return []
      return [{ lemma, relation: row.relation, slug: slugOf(row.memberWord), via: cleanText(row.via), wordType: row.wordType }]
    }),
    wordParts: (word.wordParts ?? []).flatMap((row) => {
      if (isHidden(row.partWord)) return []
      const form = cleanText(row.form)
      const lemma = cleanText(row.lemma)
      if (form === null && lemma === null) return []
      return [{ form, kind: row.kind, lemma, role: row.role, slug: slugOf(row.partWord) }]
    }),
  }
}

/** Leaves a word's relation fields out of a query: only its own page shows them. */
export const withoutRelationFields = {
  collocations: false,
  compounds: false,
  fixedPrepositions: false,
  wordFamily: false,
  wordParts: false,
} as const
