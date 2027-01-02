import 'server-only'

import type { Payload, Where } from 'payload'

import type { ExamKey } from '@/features/exams/registry'
import { isStudyAudioOf } from '@/lib/exam-audio/study-audio-name'

import type { ExamPhrase } from './phrases'
import type { FurtherStrategyPage, StrategyPage, StudyLetter, StudyLetterSummary, StudyLetterView } from './study-types'

export * from './study-types'

/**
 * The reader of study letters and strategy pages (#193), for the site. The API refuses learners
 * (`collections/ExamStudyLetters.ts`), so these reads go past access control. Only published, active documents
 * are given, those of one exam (#214).
 *
 * Seam for the studied marks: the list answers the same for everybody. A page that shows what a learner has studied
 * asks for the marks apart and joins them to these summaries by `key`.
 */

const givenOf = (exam: ExamKey): Where => ({
  and: [{ exam: { equals: exam } }, { _status: { equals: 'published' } }, { lifecycleStatus: { equals: 'active' } }, { importKey: { exists: true } }],
})

type Stored = Record<string, unknown> & { importKey?: null | string }

const summaryOf = (doc: Stored): StudyLetterSummary => ({
  key: String(doc.importKey),
  order: doc.order as number,
  register: doc.register as StudyLetter['register'],
  title: doc.title as string,
  topic: doc.topic as StudyLetter['topic'],
  ...(doc.topicIdea ? { topicIdea: doc.topicIdea as string } : {}),
})

/** The published, active study letters, in `order`. */
export async function studyLetters(payload: Payload, exam: ExamKey = 'dtz-b1'): Promise<StudyLetterSummary[]> {
  const { docs } = await payload.find({
    collection: 'exam-study-letters',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    select: { importKey: true, order: true, register: true, title: true, topic: true, topicIdea: true },
    sort: ['order', 'importKey'],
    where: givenOf(exam),
  })
  return (docs as Stored[]).map(summaryOf)
}

/** Every sentence of a letter, B1 and A2. */
const sentencesOf = (letter: StudyLetter) => [
  letter.greeting,
  ...letter.opening,
  ...letter.sections.flatMap((section) => [...section.sentences, ...section.a2]),
  ...letter.closing,
  letter.signOff,
]

/** The sentences' phrase keys of a letter. */
function phraseKeysOf(letter: StudyLetter): string[] {
  const sentences = sentencesOf(letter)
  return [...new Set(sentences.flatMap((sentence) => (sentence.phrases ?? []).map(({ phrase }) => phrase)))]
}

/** One study letter by key, without the exam phrases; null where there is none to give. The sound of a sentence needs no more. */
export async function studyLetter(payload: Payload, key: string, exam: ExamKey = 'dtz-b1'): Promise<null | StudyLetter> {
  const { docs } = await payload.find({
    collection: 'exam-study-letters',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    where: { and: [givenOf(exam), { importKey: { equals: key } }] },
  })
  const doc = docs[0] as unknown as Stored | undefined
  if (!doc) return null
  const letter = {
    closing: doc.closing,
    criteria: doc.criteria,
    greeting: doc.greeting,
    key,
    opening: doc.opening,
    order: doc.order,
    phraseTable: doc.phraseTable,
    points: (doc.points as { text: string }[]).map(({ text }) => text),
    register: doc.register,
    sections: doc.sections,
    signature: doc.signature,
    signOff: doc.signOff,
    situation: doc.situation,
    title: doc.title,
    topic: doc.topic,
    ...(doc.topicIdea ? { topicIdea: doc.topicIdea } : {}),
  } as StudyLetter
  // A recording belongs to the text it was made from: a sentence changed since has none (#197).
  for (const sentence of sentencesOf(letter)) {
    if (sentence.audio && !isStudyAudioOf(sentence.audio, sentence.german)) delete sentence.audio
  }
  return letter
}

/** One study letter by key, with the exam phrases its sentences link to; null where there is none to give. */
export async function studyLetterView(payload: Payload, key: string, exam: ExamKey = 'dtz-b1'): Promise<StudyLetterView | null> {
  const letter = await studyLetter(payload, key, exam)
  if (!letter) return null

  const keys = phraseKeysOf(letter)
  const phrases: Record<string, ExamPhrase> = {}
  if (keys.length > 0) {
    const found = await payload.find({
      collection: 'exam-phrases',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      where: { and: [givenOf(exam), { importKey: { in: keys } }] },
    })
    for (const phrase of found.docs) {
      const { english, example, german, importKey, purpose, register } = phrase
      phrases[String(importKey)] = { english, example, german, purpose, register }
    }
  }
  return { letter, phrases }
}

type StoredPage = StrategyPage & { order?: null | number; page?: null | string }

/** The published, active strategy pages of a part, the main page and the further ones. */
async function pagesOf(payload: Payload, part: string, exam: ExamKey): Promise<StoredPage[]> {
  const { docs } = await payload.find({
    collection: 'exam-strategy-pages',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    where: { and: [givenOf(exam), { part: { equals: part as never } }] },
  })
  return docs as unknown as StoredPage[]
}

/** The version in the language asked for, or else the English one. */
const inLanguage = (pages: StoredPage[], language: string) =>
  pages.find((candidate) => candidate.language === language) ?? pages.find((candidate) => candidate.language === 'en')

const textOf = ({ body, language, part, title }: StoredPage): StrategyPage => ({ body, language, part, title })

/** The main strategy page of an exam part in a language; the English one where the language has none; null where the part has no page. */
export async function strategyPage(payload: Payload, part: string, language: string, exam: ExamKey = 'dtz-b1'): Promise<null | StrategyPage> {
  const page = inLanguage((await pagesOf(payload, part, exam)).filter((candidate) => !candidate.page), language)
  return page ? textOf(page) : null
}

/** The further pages of a part (#282) in their order, each in the language asked for or else in English. */
export async function furtherStrategyPages(payload: Payload, part: string, language: string, exam: ExamKey = 'dtz-b1'): Promise<FurtherStrategyPage[]> {
  const further = (await pagesOf(payload, part, exam)).filter((candidate) => candidate.page)
  return [...new Set(further.map(({ page }) => page!))]
    .flatMap((name) => {
      const page = inLanguage(further.filter((candidate) => candidate.page === name), language)
      return page ? [{ ...textOf(page), order: page.order ?? 0, page: name }] : []
    })
    .sort((a, b) => a.order - b.order || (a.page < b.page ? -1 : 1))
}
