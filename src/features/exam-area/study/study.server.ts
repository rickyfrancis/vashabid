import 'server-only'

import type { Payload } from 'payload'

import { cache } from 'react'

import { getSession } from '@/features/auth/session.server'
import { furtherStrategyPages, strategyPage, studyLetters, studyLetterView } from '@/features/exam/study'
import type { ExamKey } from '@/features/exams/registry'
import { actingUser } from '@/features/learning/learner-state.server'
import { fsrs } from '@/features/learning/fsrs-scheduler'
import { PayloadReviewCards } from '@/features/learning/review-repository'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { StudyMarkService, type Reader } from './marks'
import { PayloadStudyMarks } from './marks-repository'
import { PracticePhraseService } from './practise-phrase'
import { studyProgress, type StudyProgress } from './progress'
import type { StudySource } from './source'
import type { LearningMaterial } from '../learning/parts'

/** The bundle's reader (#193), each read once per request. */
const letters = cache(async () => studyLetters(await getPayloadClient()))
const letterView = cache(async (key: string) => studyLetterView(await getPayloadClient(), key))
const strategy = cache(async (part: string, language: 'de' | 'en') => strategyPage(await getPayloadClient(), part, language))

const furtherPages = cache(async (part: string, language: 'de' | 'en') => furtherStrategyPages(await getPayloadClient(), part, language))

export const studySource = (): StudySource => ({ furtherPages, letters, letterView, strategyPage: strategy })

export const studyMarkService = () => new StudyMarkService((reader) => new PayloadStudyMarks(reader), studySource())

/**
 * The id of the published, active exam phrase with this key of the bundle. Learners cannot read exam phrases through
 * the API, so this reads them as the review does, after the DTZ has been asked for.
 */
export async function findPhraseId(key: string, exam: ExamKey = 'dtz-b1', payload: () => Promise<Payload> = getPayloadClient): Promise<null | number> {
  const { docs } = await (await payload()).find({
    collection: 'exam-phrases',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    pagination: false,
    select: { importKey: true },
    where: { and: [{ exam: { equals: exam } }, { importKey: { equals: key } }, { _status: { equals: 'published' } }, { lifecycleStatus: { equals: 'active' } }] },
  })
  return docs[0] ? Number(docs[0].id) : null
}

export async function practisePhraseService() {
  return new PracticePhraseService((reader) => new PayloadReviewCards(reader), findPhraseId, await fsrs(), studySource())
}

/** The signed-in learner's keys of the letters they have studied. */
export async function studiedKeys(): Promise<string[]> {
  const session = await getSession()
  if (!session) return []
  const reader: Reader = actingUser(session)
  return new PayloadStudyMarks(reader).studied(reader.id)
}

/** How many study letters there are and how many are studied. */
async function studyProgressFor(): Promise<StudyProgress> {
  const [all, studied] = await Promise.all([letters(), studiedKeys()])
  return studyProgress(all, studied)
}

/** What the Learning tab (#206) lists of each part, and Practise links to. */
export async function learningMaterial(): Promise<LearningMaterial> {
  const [progress, page, further] = await Promise.all([studyProgressFor(), strategy('schreiben', 'en'), furtherPages('schreiben', 'en')])
  return { schreiben: { letters: progress, strategy: page !== null || further.length > 0 } }
}
