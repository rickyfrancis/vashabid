import { DatabaseSync } from 'node:sqlite'

import {
  wordTypes,
  wordUsageLabels,
  type WordType,
  type WordUsageLabel,
} from '@/features/words/constants'
import { cefrLevels, type CefrLevel } from '@/lib/content/cefr'
import {
  wordImportKey,
  type PreparedBundle,
  type PreparedWord,
} from './bundle'
import { prepareBatches } from './batches'
import { prepareCefrMilestones } from './cefr-milestones'
import { prepareOutsideLinks } from './outside-links'
import { readWordMeanings } from './meanings-prepare'
import { linkRelationExamples, readWordRelations } from './word-relations-prepare'
import { readTopicTags } from './topic-tags'
import { readGenderRules } from './gender-rules'
import { readExamples } from './examples-prepare'
import { readReadingPool } from './reading-pool'
import { readGradedInputLinks } from './graded-input-links'
import { readPhrases, selectPhrases } from './phrases'
import { mainPhraseOf, readMainPhrases } from './main-phrases'
import { pronunciationOf, readPronunciations } from './pronunciation'
import { toDetailedWordTypes } from './detailed-word-types'
import { readVerbForms } from './verb-forms'
import { readWordForms } from './word-forms'
import { noWordMeasures, prepareWordMeasures } from './word-measures'
import {
  readGrammarTopics,
  selectGrammarSubset,
  type GrammarSubset,
} from './prepare-grammar-topics'
import { exercisesOfTopics, readGrammarExercises } from './prepare-grammar-exercises'
import { readGrammarMistakes, selectGrammarMistakes } from './grammar-mistakes'
import { readSources } from './sources'
import { readLearnerErrors } from './learner-errors'
import { readFalseFriends } from './false-friends'
import { readExampleGrammar, readGrammarExamples } from './grammar-examples-prepare'
import type { FormLookup } from '@/features/token-links'
import { preparedFormLookup, preparedTokenLinks, readFormsSeen, scoreAgreement } from './token-links'

export interface WorterSource {
  sha256: string
  version: string
}

export interface PrepareOptions {
  /** Only these batches (the seed fixture); every word when left out. */
  batches?: readonly number[]
  databasePath: string
  /** Words added to the chosen batches by import key (the seed fixture). */
  extraImportKeys?: readonly string[]
  /** Phrases added by their text to those whose words the bundle all holds (the seed fixture). */
  extraPhrases?: readonly string[]
  /** Only these grammar topics and their prerequisites (the seed fixture); every topic when left out. */
  grammarSubset?: GrammarSubset
  /** Only these batches' reading sentences (the seed fixture); `batches`' when left out. */
  readingBatches?: readonly number[]
  /**
   * Wraps the form lookup the token links are made with: the seed fixture
   * records what its sentences ask for (`recordingFormLookup`).
   */
  wrapFormLookup?: (lookup: FormLookup<string>) => FormLookup<string>
  source: WorterSource
}

interface WordRow {
  batch: number
  cefr: null | string
  cefr_source: null | string
  display: string
  english: null | string
  gender: null | string
  id: number
  lemma: string
  pos: string
  pos_de: null | string
  rank: number
  usage: null | string
}

/** Wörter's own names in kebab-case (`article/determiner` → `article-determiner`). */
export function kebab(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function toWordType(row: WordRow): WordType {
  const wordType = kebab(row.pos)
  if (!(wordTypes as readonly string[]).includes(wordType)) {
    throw new Error(`Unknown Wörter part of speech "${row.pos}" for ${row.display}`)
  }
  return wordType as WordType
}

function toCefrLevel(row: WordRow): CefrLevel {
  if (!(cefrLevels as readonly (null | string)[]).includes(row.cefr)) {
    throw new Error(`Unknown CEFR level "${row.cefr}" for ${row.display}`)
  }
  return row.cefr as CefrLevel
}

const genderArticles: Record<string, 'das' | 'der' | 'die'> = {
  f: 'die',
  m: 'der',
  n: 'das',
}

function toGender(row: WordRow): PreparedWord['gender'] {
  return row.gender ? (genderArticles[row.gender] ?? null) : null
}

function jsonList(value: null | string, what: string, row: WordRow): string[] {
  if (value === null || value.trim() === '') return []
  const parsed: unknown = JSON.parse(value)
  if (!Array.isArray(parsed) || parsed.some((entry) => typeof entry !== 'string')) {
    throw new Error(`Wörter ${what} of ${row.display} is not a list of strings`)
  }
  return parsed as string[]
}

function toEnglishTerms(row: WordRow): string[] {
  const terms = jsonList(row.english, 'English', row)
    .map((term) => term.trim())
    .filter((term) => term.length > 0)
  return [...new Set(terms)]
}

function toUsageLabels(row: WordRow): WordUsageLabel[] {
  const labels = jsonList(row.usage, 'usage labels', row).map((label) => {
    const value = kebab(label)
    if (!(wordUsageLabels as readonly string[]).includes(value)) {
      throw new Error(`Unknown Wörter usage label "${label}" for ${row.display}`)
    }
    return value as WordUsageLabel
  })
  return [...new Set(labels)]
}

/** The existing slug style (`der-termin`), with German letters spelt out. */
export function headwordSlug(headword: string): string {
  return kebab(
    headword
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/Ä/g, 'Ae')
      .replace(/Ö/g, 'Oe')
      .replace(/Ü/g, 'Ue')
      .replace(/ß/g, 'ss'),
  )
}

/**
 * Words come in rank order, so the more frequent of two words with one
 * headword keeps the plain slug and the other gets its part of speech.
 */
function assignSlugs(words: PreparedWord[]): void {
  const taken = new Set<string>()
  for (const word of words) {
    const plain = word.slug
    const slug = taken.has(plain) ? `${plain}-${word.wordType}` : plain
    if (taken.has(slug)) {
      throw new Error(`Slug ${slug} of ${word.importKey} is already taken`)
    }
    taken.add(slug)
    word.slug = slug
  }
}

/** Runs a reader on the Wörter database, opened read-only. */
function readDatabase<T>(databasePath: string, read: (database: DatabaseSync) => T): T {
  const database = new DatabaseSync(databasePath, { readOnly: true })
  try {
    return read(database)
  } finally {
    database.close()
  }
}

function readWords(databasePath: string): WordRow[] {
  const database = new DatabaseSync(databasePath, { readOnly: true })
  try {
    return database
      .prepare(
        `SELECT id, rank, batch, lemma, display, pos, pos_de, gender, english, cefr, cefr_source, usage
         FROM words ORDER BY rank`,
      )
      .all() as unknown as WordRow[]
  } finally {
    database.close()
  }
}

/** The chosen words by Wörter's word id. */
function wordsByWorterID(
  rows: readonly WordRow[],
  allWords: readonly PreparedWord[],
  chosen: readonly PreparedWord[],
): Map<number, PreparedWord> {
  const keep = new Set(chosen)
  return new Map(
    rows.flatMap((row, index) => (keep.has(allWords[index]) ? [[row.id, allWords[index]] as const] : [])),
  )
}

/** The prepare options that narrow Wörter: all but the database and its source. */
function narrowingOptions(options: PrepareOptions): [string, unknown][] {
  const { databasePath, source, ...narrowing } = options
  void databasePath
  void source
  return Object.entries(narrowing).filter(([, option]) => option !== undefined)
}

/** An option that selects nothing: an empty list, or an object of empty lists. */
function selectsNothing(option: unknown): boolean {
  if (Array.isArray(option)) return option.length === 0
  if (option !== null && typeof option === 'object') return Object.values(option).every(selectsNothing)
  return false
}

/**
 * Whether prepare keeps only part of Wörter: any narrowing option (batches,
 * extra words, a grammar subset, and any option added later) makes its
 * bundle a subset, whose load archives nothing.
 */
export function narrowsWorter(options: PrepareOptions): boolean {
  return narrowingOptions(options).length > 0
}

/**
 * A narrowing option given but empty would select nothing and, if it counted
 * as no option, make a bundle that archives everything: refused.
 */
function checkNarrowingOptions(options: PrepareOptions): void {
  for (const [name, option] of narrowingOptions(options)) {
    if (selectsNothing(option)) {
      throw new Error(`The prepare option ${name} is empty: it would select nothing. Leave it out to prepare all of Wörter.`)
    }
  }
}

/** A verb's forms (#21) as `PreparedWord` carries them: only verbs have them. */
function verbFormsOf(verbForms: ReturnType<typeof readVerbForms>, rank: number) {
  const verb = verbForms.get(rank)
  return verb ? { verb } : {}
}

/**
 * prepare: a Wörter database → a prepared bundle. Pure: opens the database
 * read-only, touches no Payload and no network.
 */
export function prepareBundle(options: PrepareOptions): PreparedBundle {
  checkNarrowingOptions(options)
  const {
    batches,
    databasePath,
    extraImportKeys = [],
    extraPhrases,
    grammarSubset,
    readingBatches = batches,
    source,
    wrapFormLookup = (lookup) => lookup,
  } = options
  const forms = readWordForms(databasePath)
  const verbForms = readVerbForms(databasePath)
  const measures = prepareWordMeasures(databasePath)
  const formsSeen = readFormsSeen(databasePath)
  const mainPhrases = readMainPhrases(databasePath)
  const pronunciations = readPronunciations(databasePath)
  const rows = readWords(databasePath)
  const allWords: PreparedWord[] = rows.map((row) => {
    const wordType = toWordType(row)
    return {
      ...forms.get(row.rank),
      ...verbFormsOf(verbForms, row.rank),
      ...mainPhraseOf(mainPhrases, row.rank),
      ...pronunciationOf(pronunciations, row.rank),
      ...toDetailedWordTypes(jsonList(row.pos_de, 'detailed word types', row), wordType, row.display),
      batch: row.batch,
      // Wörter's provenance column is left out; only "estimated" survives.
      cefrEstimated: row.cefr_source === 'estimated_from_rank',
      cefrLevel: toCefrLevel(row),
      englishTerms: toEnglishTerms(row),
      formsSeen: formsSeen.get(row.rank) ?? [],
      gender: wordType === 'noun' ? toGender(row) : null,
      headword: row.display.trim(),
      importKey: wordImportKey(row.lemma.trim(), wordType),
      lemma: row.lemma.trim(),
      measures: measures.get(row.rank) ?? noWordMeasures,
      rank: row.rank,
      slug: headwordSlug(row.display),
      usageLabels: toUsageLabels(row),
      wordType,
    }
  })

  const meanings = readWordMeanings(
    databasePath,
    new Map(rows.map((row, index) => [row.id, allWords[index]])),
  )
  const relations = readWordRelations(
    databasePath,
    new Map(rows.map((row, index) => [row.id, allWords[index]])),
  )
  for (const [index, word] of allWords.entries()) {
    Object.assign(word, meanings.get(rows[index].id), relations.get(rows[index].id))
  }

  // Slugs over every word first, so a subset gets the full import's slugs.
  assignSlugs(allWords)
  for (const importKey of extraImportKeys) {
    if (!allWords.some((word) => word.importKey === importKey)) {
      throw new Error(`Extra word ${importKey} is not in the Wörter database`)
    }
  }
  const words = batches
    ? allWords.filter(
        (word) =>
          batches.includes(word.batch) || extraImportKeys.includes(word.importKey),
      )
    : allWords

  const allGrammarTopics = readDatabase(databasePath, readGrammarTopics)
  const grammarTopics = grammarSubset
    ? selectGrammarSubset(allGrammarTopics, grammarSubset)
    : allGrammarTopics
  const grammarExercises = exercisesOfTopics(
    readDatabase(databasePath, readGrammarExercises),
    allGrammarTopics,
    grammarTopics,
  )

  // Token links (#24) over every Wörter word, so a subset links as the full
  // import does: a word's examples and a grammar topic's (#31) alike.
  const formLookup = wrapFormLookup(preparedFormLookup(allWords))
  // A word's collocation and fixed preposition examples are linked the same way (#25).
  linkRelationExamples(words, formLookup)
  const examples = [
    ...readExamples(
      databasePath,
      wordsByWorterID(rows, allWords, words),
      readDatabase(databasePath, (database) => readExampleGrammar(database, allGrammarTopics)),
    ),
    ...readDatabase(databasePath, (database) => readGrammarExamples(database, allGrammarTopics, grammarTopics)),
  ].map((example) => ({ ...example, tokens: preparedTokenLinks(example.germanSentence, formLookup) }))
  // Reading sentences (#34) are linked the same way.
  const readingPool = readReadingPool(databasePath, readingBatches).map((sentence) => ({
    ...sentence,
    tokens: preparedTokenLinks(sentence.germanSentence, formLookup),
  }))

  const collections = {
    'gender-rules': readGenderRules(databasePath),
    'topic-tags': readTopicTags(databasePath),
    words,
    batches: prepareBatches(databasePath, { batches }),
    'grammar-topics': grammarTopics,
    'grammar-exercises': grammarExercises,
    // Mistakes (#33) of the bundle's topics and words.
    'grammar-mistakes': selectGrammarMistakes(
      readDatabase(databasePath, (database) =>
        readGrammarMistakes(
          database,
          new Map(rows.map((row, index) => [row.id, allWords[index].importKey])),
          new Set(allGrammarTopics.map((topic) => topic.importKey)),
        ),
      ),
      { narrowed: narrowsWorter(options), topics: grammarTopics, words },
    ),
    // Every learner error (#33), also in a subset: they are few.
    'learner-errors': readDatabase(databasePath, (database) =>
      readLearnerErrors(database, new Set(allGrammarTopics.map((topic) => topic.importKey))),
    ),
    // Every false friend (#33), linked to its list word by lemma.
    'false-friends': readDatabase(databasePath, (database) => readFalseFriends(database, allWords)),
    examples,
    'reading-pool': readingPool,
    'graded-input-links': readGradedInputLinks(databasePath),
    // Phrases (#26) whose words the bundle all holds, and the extra ones.
    phrases: selectPhrases(
      readPhrases(databasePath, new Map(rows.map((row, index) => [row.id, allWords[index]]))),
      words,
      extraPhrases,
    ),
    // Every outside source (#97), also in a subset: the sources page credits them all.
    sources: readDatabase(databasePath, readSources),
  }

  const globals = {
    'cefr-milestones': prepareCefrMilestones(databasePath),
    'outside-links': prepareOutsideLinks(databasePath),
  }

  return {
    collections,
    globals,
    manifest: {
      counts: {
        'gender-rules': collections['gender-rules'].length,
        'topic-tags': collections['topic-tags'].length,
        words: words.length,
        batches: collections.batches.length,
        'grammar-topics': grammarTopics.length,
        'grammar-exercises': grammarExercises.length,
        'grammar-mistakes': collections['grammar-mistakes'].length,
        'learner-errors': collections['learner-errors'].length,
        'false-friends': collections['false-friends'].length,
        examples: collections.examples.length,
        'reading-pool': readingPool.length,
        'graded-input-links': collections['graded-input-links'].length,
        phrases: collections.phrases.length,
        sources: collections.sources.length,
        'cefr-milestones': 1,
        'outside-links': 1,
      },
      scoreAgreement: scoreAgreement(examples, formLookup),
      sourceSha256: source.sha256,
      subset: narrowsWorter(options),
      worterVersion: source.version,
    },
  }
}
