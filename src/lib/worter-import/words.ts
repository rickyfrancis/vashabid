import type { RequiredDataFromCollectionSlug } from 'payload'

import type { PreparedWord } from './bundle'
import type { ImportedCollection } from './imported-collection'
import { wordMeasuresValues } from './word-measures'

type Data = Record<string, unknown>

function englishTerms(source: Data): string[] {
  const english = source.english as { meanings?: { meaning?: unknown }[] | null } | null
  return (english?.meanings ?? []).map((row) => String(row.meaning ?? ''))
}

/** A word's imported fields, as the import writes them (create and update). */
function importedWordFields(word: PreparedWord) {
  return {
    batch: word.batch,
    cefrEstimated: word.cefrEstimated,
    cefrLevel: word.cefrLevel,
    english: {
      meanings: word.englishTerms.map((meaning) => ({ meaning })),
    },
    gender: word.gender,
    headword: word.headword,
    lemma: word.lemma,
    measures: { ...word.measures },
    rank: word.rank,
    usageLabels: [...word.usageLabels],
    wordType: word.wordType,
  }
}

/** The Payload document for a prepared word: published, as reviewed (ADR 0005). */
export function toWordData(word: PreparedWord): RequiredDataFromCollectionSlug<'words'> {
  return {
    ...importedWordFields(word),
    _status: 'published',
    generateSlug: false,
    importKey: word.importKey,
    lifecycleStatus: 'active',
    review: {
      audioReviewed: false,
      banglaReviewed: false,
      englishReviewed: true,
      germanReviewed: true,
      quizReviewed: false,
    },
    // Locked once assigned: an update never rewrites it.
    slug: word.slug,
  }
}

/** A word's imported fields as #18's import fingerprinted them. */
const wordFieldsOf18 = [
  'batch',
  'cefrEstimated',
  'cefrLevel',
  'englishTerms',
  'gender',
  'headword',
  'lemma',
  'rank',
  'usageLabels',
  'wordType',
] as const

/** Words take part in re-imports by their import key (lemma + part of speech). */
export const importedWords: ImportedCollection<PreparedWord> = {
  collection: 'words',
  createData: toWordData,
  // Stored fingerprints from before #61: #18's fields, then #27's measured figures.
  fieldsBeforeRecording: [wordFieldsOf18, [...wordFieldsOf18, 'measures']],
  importedValues: (source) => ({
    batch: source.batch ?? null,
    cefrEstimated: source.cefrEstimated ?? false,
    cefrLevel: source.cefrLevel ?? null,
    englishTerms: englishTerms(source),
    gender: source.gender ?? null,
    headword: source.headword ?? null,
    lemma: source.lemma ?? null,
    measures: wordMeasuresValues(source.measures),
    rank: source.rank ?? null,
    usageLabels: (source.usageLabels as unknown[] | null | undefined) ?? [],
    wordType: source.wordType ?? null,
  }),
  title: (doc) => String(doc.headword ?? ''),
  updateData: importedWordFields,
}
