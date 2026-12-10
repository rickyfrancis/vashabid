import type { Word } from '@payload-types'

import { cleanText } from '@/lib/content'
import type {
  CollocationPattern,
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
  preposition: string
}

/** A collocation the word page shows (weak ones are left out). */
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
  compounds: WordDetailCompoundViewModel[]
  fixedPrepositions: WordDetailFixedPrepositionViewModel[]
  wordFamily: WordDetailFamilyMemberViewModel[]
  wordParts: WordDetailWordPartViewModel[]
}

type RelationWord = Pick<Word, 'collocations' | 'compounds' | 'fixedPrepositions' | 'wordFamily' | 'wordParts'>

/** The collocations the page shows: weak ones are imported but not shown. */
function shownCollocations(word: RelationWord) {
  return (word.collocations ?? []).filter((row) => row.weak !== true && cleanText(row.partner) !== null)
}

/** The import keys of the list words a word's relations name, each once. */
export function relationImportKeys(word: RelationWord): string[] {
  const keys = [
    ...shownCollocations(word).map((row) => row.partnerWord),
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
 * A word's relations for its page: the fixed prepositions, the non-weak
 * collocations, the family, the common compounds and how the word is built.
 * A related word links to its page only while it is a published, active list
 * word (`linkedWords` holds only those) and not the word itself.
 */
export function toRelationsViewModel(
  word: RelationWord & Pick<Word, 'id'>,
  linkedWords: readonly LinkedWord[],
): WordDetailRelationsViewModel {
  const slugs = new Map(
    linkedWords
      .filter((linked) => linked.id !== word.id && linked.importKey)
      .map((linked) => [linked.importKey as string, linked.slug]),
  )
  const slugOf = (key: null | string | undefined) => {
    const importKey = cleanText(key)
    return importKey === null ? null : (slugs.get(importKey) ?? null)
  }

  return {
    collocations: shownCollocations(word).flatMap((row) => {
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
    }),
    compounds: (word.compounds ?? []).flatMap((row) => {
      const lemma = cleanText(row.lemma)
      return lemma === null ? [] : [{ lemma, slug: slugOf(row.compoundWord), wordType: row.wordType }]
    }),
    fixedPrepositions: (word.fixedPrepositions ?? []).flatMap((row) => {
      const display = cleanText(row.display)
      const preposition = cleanText(row.preposition)
      if (display === null || preposition === null) return []
      return [
        {
          display,
          english: cleanText(row.english),
          example: toExample(row.example),
          grammaticalCase: row.grammaticalCase ?? null,
          preposition,
        },
      ]
    }),
    wordFamily: (word.wordFamily ?? []).flatMap((row) => {
      const lemma = cleanText(row.lemma)
      if (lemma === null) return []
      return [{ lemma, relation: row.relation, slug: slugOf(row.memberWord), via: cleanText(row.via), wordType: row.wordType }]
    }),
    wordParts: (word.wordParts ?? []).flatMap((row) => {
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
