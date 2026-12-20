import 'server-only'

import { getSession } from '@/features/auth/session.server'
import { actingUser } from '@/features/learning/learner-state.server'
import { fsrs } from '@/features/learning/fsrs-scheduler'
import { PayloadReviewCards } from '@/features/learning/review-repository'
import { findPublished } from '@/lib/payload'
import { fixtureStudySource } from './fixture'
import { StudyMarkService, type Reader } from './marks'
import { PayloadStudyMarks } from './marks-repository'
import { PracticePhraseService } from './practise-phrase'
import { studyProgress, type StudyProgress } from './progress'
import type { StudySource } from './source'

/** The study letters. Until the bundle's reader (#193) is in, the invented example letters. */
export function studySource(): StudySource {
  return fixtureStudySource()
}

export const studyMarkService = () => new StudyMarkService((reader) => new PayloadStudyMarks(reader), studySource())

/** The id of the published, active exam phrase with this German text, as the learner is given it. */
async function findPhraseId(german: string): Promise<null | number> {
  const { docs } = await findPublished('exam-phrases', {
    depth: 0,
    limit: 1,
    select: { german: true },
    where: { and: [{ german: { equals: german } }, { lifecycleStatus: { equals: 'active' } }] },
  })
  return docs[0] ? Number(docs[0].id) : null
}

export async function practisePhraseService() {
  return new PracticePhraseService((reader) => new PayloadReviewCards(reader), findPhraseId, await fsrs())
}

/** The signed-in learner, as the study actions act for them; null for a visitor. */
export async function studyReader(): Promise<null | Reader> {
  const session = await getSession()
  return session ? actingUser(session) : null
}

/** The keys of the letters the signed-in learner has studied. */
export async function studiedKeys(): Promise<string[]> {
  const reader = await studyReader()
  return reader ? new PayloadStudyMarks(reader).studied(reader.id) : []
}

/** What the Practise page says of the study letters: how many there are and how many are studied. */
export async function studyProgressFor(): Promise<StudyProgress> {
  const [letters, studied] = await Promise.all([studySource().letters(), studiedKeys()])
  return studyProgress(letters, studied)
}
