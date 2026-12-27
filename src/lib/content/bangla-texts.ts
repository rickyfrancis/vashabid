import { canonicalJson, importFingerprint } from '@/lib/worter-import/fingerprint'

/** The collections with Bangla fields, and so with a Bangla status (#43). */
export const banglaCollections = [
  'words',
  'examples',
  'reading-pool',
  'phrases',
  'grammar-topics',
  'scenarios',
  'memory-hooks',
  'topic-tags',
] as const
export type BanglaCollection = (typeof banglaCollections)[number]

type Data = Record<string, unknown>

const group = (value: unknown): Data => (value !== null && typeof value === 'object' ? (value as Data) : {})
const rows = (value: unknown): Data[] => (Array.isArray(value) ? value.map(group) : [])
const text = (value: unknown): null | string => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null)
const texts = (values: unknown[]): string[] => values.flatMap((value) => text(value) ?? [])
const column = (value: unknown, name: string): string[] => texts(rows(value).map((row) => row[name]))
/** A relationship's id, populated or not. */
const idOf = (value: unknown): unknown => (value !== null && typeof value === 'object' ? (value as Data).id : (value ?? null))

/**
 * A rich text's words. Its formatting is left out: the editor may write it
 * differently on a save that changed no text.
 */
function richText(value: unknown): null | string {
  const walk = (node: Data): string =>
    typeof node.text === 'string' ? node.text : rows(node.children).map(walk).join(node.type === 'root' ? '\n' : '')
  return text(walk(group(group(value).root)))
}

interface Texts {
  /** The collection's Bangla fields. */
  bangla: (doc: Data) => Record<string, null | string | string[]>
  /** The German text and the English counterparts of the Bangla fields. */
  source: (doc: Data) => Record<string, unknown>
}

/** A sentence and its translation: an example's and a reading sentence's. */
const sentence: Texts = {
  bangla: (doc) => ({ translation: text(group(doc.bangla).translation) }),
  source: (doc) => ({ english: text(group(doc.english).translation), german: text(doc.germanSentence) }),
}

/**
 * What the Bangla of each collection is and what it is based on. The source
 * texts are a stored fingerprint: a text added here later must leave the
 * fingerprints already stored valid.
 */
const collections: Record<BanglaCollection, Texts> = {
  examples: sentence,
  'grammar-topics': {
    bangla: (doc) => ({
      examples: column(doc.examples, 'banglaExplanation'),
      explanation: richText(group(doc.bangla).explanation),
      mistakes: column(group(doc.bangla).commonMistakes, 'mistake'),
    }),
    source: (doc) => ({
      examples: rows(doc.examples).map((row) => [text(row.germanSentence), text(row.englishExplanation)]),
      explanations: rows(group(doc.english).explanations).map((row) => richText(row.explanation)),
      german: text(doc.name),
      mistakes: column(group(doc.english).commonMistakes, 'mistake'),
    }),
  },
  'memory-hooks': {
    bangla: (doc) => ({ keyword: text(group(doc.bangla).keyword), scene: text(group(doc.bangla).scene) }),
    source: (doc) => ({
      keyword: text(group(doc.english).keyword),
      scene: text(group(doc.english).scene),
      word: idOf(doc.word),
    }),
  },
  phrases: {
    bangla: (doc) => {
      const bangla = group(doc.bangla)
      return {
        example: text(bangla.exampleTranslation),
        explanation: text(bangla.explanation),
        meaning: text(bangla.meaning),
      }
    },
    source: (doc) => ({
      english: column(group(doc.english).terms, 'term'),
      example: text(group(doc.example).germanSentence),
      exampleEnglish: text(group(doc.example).englishTranslation),
      german: text(doc.phrase),
      note: text(doc.germanNote),
    }),
  },
  'reading-pool': sentence,
  scenarios: {
    bangla: (doc) => ({
      culturalNotes: column(group(doc.bangla).culturalNotes, 'note'),
      dialogue: column(doc.dialogue, 'banglaExplanation'),
      explanation: richText(group(doc.bangla).explanation),
    }),
    source: (doc) => ({
      culturalNotes: column(group(doc.english).culturalNotes, 'note'),
      dialogue: rows(doc.dialogue).map((row) => [text(row.germanLine), text(row.englishExplanation)]),
      explanation: richText(group(doc.english).explanation),
      german: [text(doc.title), text(doc.learnerGoal)],
    }),
  },
  'topic-tags': {
    bangla: (doc) => ({ description: text(group(doc.bangla).description) }),
    source: (doc) => ({
      english: [text(group(doc.english).description), text(group(doc.english).name)],
      german: text(doc.name),
    }),
  },
  words: {
    bangla: (doc) => {
      const bangla = group(doc.bangla)
      return {
        explanation: text(bangla.explanation),
        hints: column(bangla.pronunciationHints, 'hint'),
        meanings: column(bangla.meanings, 'meaning'),
        mistakes: column(bangla.commonMistakes, 'mistake'),
        romanized: text(bangla.romanizedHelper),
      }
    },
    source: (doc) => ({
      explanation: text(group(doc.english).explanation),
      german: text(doc.headword),
      meanings: column(group(doc.english).meanings, 'meaning'),
      mistakes: column(group(doc.english).commonMistakes, 'mistake'),
    }),
  },
}

/**
 * A document's Bangla as one comparable string (empty when it has none), and
 * the fingerprint of the German and English texts it is based on.
 */
export function banglaTexts(collection: BanglaCollection, doc: Data): { bangla: string; source: string } {
  const { bangla, source } = collections[collection]
  const found = bangla(doc)
  const has = Object.values(found).some((value) => (Array.isArray(value) ? value.length > 0 : value !== null))
  return { bangla: has ? canonicalJson(found) : '', source: importFingerprint(source(doc)) }
}
