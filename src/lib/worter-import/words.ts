import type { RequiredDataFromCollectionSlug } from 'payload'

import type { PreparedWord } from './bundle'
import type { ImportedCollection, ImportReferences } from './imported-collection'
import { importedMeaningValues, meaningFieldsData } from './meanings'
import { detailedWordTypesValues } from './detailed-word-types'
import { verbFormsData, verbFormsValues } from './verb-forms'
import { wordFormsData, wordFormsValues } from './word-forms'
import { wordMeasuresValues } from './word-measures'
import { formsSeenValues } from './token-links'
import { wordRelationsData, wordRelationsValues } from './word-relations'
import { mainPhraseData, mainPhraseValues } from './main-phrases'
import { pronunciationData, pronunciationValues } from './pronunciation'

type Data = Record<string, unknown>

function englishTerms(source: Data): string[] {
  const english = source.english as { meanings?: { meaning?: unknown }[] | null } | null
  return (english?.meanings ?? []).map((row) => String(row.meaning ?? ''))
}

/** A word's imported fields, as the import writes them (create and update). */
function importedWordFields(word: PreparedWord, references: ImportReferences) {
  return {
    ...wordFormsData(word, references),
    ...verbFormsData(word),
    batch: word.batch,
    cefrEstimated: word.cefrEstimated,
    cefrLevel: word.cefrLevel,
    detailedWordTypes: [...(word.detailedWordTypes ?? [])],
    english: {
      meanings: word.englishTerms.map((meaning) => ({ meaning })),
    },
    formsSeen: [...(word.formsSeen ?? [])],
    gender: word.gender,
    headword: word.headword,
    lemma: word.lemma,
    measures: { ...word.measures },
    rank: word.rank,
    usageLabels: [...word.usageLabels],
    wordType: word.wordType,
    ...meaningFieldsData(word, references),
    ...wordRelationsData(word, references),
    ...mainPhraseData(word),
    ...pronunciationData(word),
  }
}

/** The Payload document for a prepared word: published, as reviewed (ADR 0005). */
export function toWordData(
  word: PreparedWord,
  references: ImportReferences = {},
): RequiredDataFromCollectionSlug<'words'> {
  return {
    ...importedWordFields(word, references),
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
  // Kept by the save hook and refreshed after the load (`refreshSearchIndex`).
  derivedFields: ['searchIndex'],
  // Stored fingerprints from before #61: #18's fields, then #27's measured
  // figures, then #20's forms, #22's meanings and #21's verb forms (each
  // group or list only where the word has it).
  fieldsBeforeRecording: [
    wordFieldsOf18,
    [...wordFieldsOf18, 'measures'],
    [...wordFieldsOf18, 'measures', 'noun', 'adjective', 'preposition'],
    [...wordFieldsOf18, 'measures', 'noun', 'adjective', 'preposition', 'meanings', 'synonyms', 'topSynonyms'],
    [...wordFieldsOf18, 'measures', 'noun', 'adjective', 'preposition', 'meanings', 'synonyms', 'topSynonyms', 'verb'],
  ],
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
    ...detailedWordTypesValues(source),
    ...importedMeaningValues(source),
    ...wordFormsValues(source),
    ...verbFormsValues(source),
    ...formsSeenValues(source),
    ...wordRelationsValues(source),
    ...mainPhraseValues(source),
    ...pronunciationValues(source),
  }),
  title: (doc) => String(doc.headword ?? ''),
  updateData: importedWordFields,
}
