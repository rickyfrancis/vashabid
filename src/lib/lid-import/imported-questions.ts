import type { ImportedCollection } from '../worter-import/imported-collection'
import type { CatalogueQuestion } from './catalogue'

/**
 * How a catalogue question (#152) is stored, and how it takes part in the re-import rules (ADR 0001, 0008). Its picture is
 * a file of the private folder, named by its hash: a picture that changes is a new file, so the question counts as
 * changed.
 */

type Data = Record<string, unknown>

export interface StoredPicture {
  alt: string
  credit: null | string
  /** The name of the file in the private folder. */
  file: string
  mimeType: string
}

export interface LidQuestionRow {
  importKey: string
  picture: null | StoredPicture
  question: CatalogueQuestion
}

const group = (value: unknown): Data => (value !== null && typeof value === 'object' ? (value as Data) : {})

const questionFields = ({ picture, question }: LidQuestionRow) => ({
  answer: question.answer,
  explanation: { english: question.explanation?.english ?? null, german: question.explanation?.german ?? null },
  number: question.number,
  options: question.options.map((text) => ({ text })),
  picture: { alt: picture?.alt ?? null, credit: picture?.credit ?? null, file: picture?.file ?? null, mimeType: picture?.mimeType ?? null },
  question: question.question,
  state: question.state,
  topic: question.topic,
})

export const lidQuestionTitle = (doc: Data): string => String(doc.question ?? '')

export const importedLidQuestions: ImportedCollection<LidQuestionRow> = {
  collection: 'lid-questions',
  // Published as it is, like the exam tasks: the checker and the author come before it (ADR 0005, 0008).
  createData: (row) => ({ ...questionFields(row), _status: 'published', importKey: row.importKey, lifecycleStatus: 'active' }),
  importedValues: (source) => {
    const explanation = group(source.explanation)
    const picture = group(source.picture)
    return {
      answer: source.answer ?? null,
      explanation: { english: explanation.english ?? null, german: explanation.german ?? null },
      number: source.number ?? null,
      options: (Array.isArray(source.options) ? (source.options as Data[]) : []).map(({ text }) => text ?? null),
      picture: { alt: picture.alt ?? null, credit: picture.credit ?? null, file: picture.file ?? null, mimeType: picture.mimeType ?? null },
      question: source.question ?? null,
      state: source.state ?? null,
      topic: source.topic ?? null,
    }
  },
  title: lidQuestionTitle,
  updateData: questionFields,
}
