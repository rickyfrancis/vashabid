import 'server-only'

import { cache } from 'react'

import { getSession } from '@/features/auth/session.server'
import { actingUser } from '@/features/learning/learner-state.server'
import { findPublished } from '@/lib/payload'
import { ReadMarkService, type Reader } from './read-marks'
import { PayloadReadMarks } from './read-marks-repository'

/** A published, active reading sentence's id, as the public sees it. */
async function findPublishedSentenceId(id: number): Promise<null | number> {
  const { docs } = await findPublished('reading-pool', {
    depth: 0,
    limit: 1,
    select: { lifecycleStatus: true },
    where: { and: [{ id: { equals: id } }, { lifecycleStatus: { equals: 'active' } }] },
  })
  return docs[0] ? Number(docs[0].id) : null
}

export function readMarkService(): ReadMarkService {
  return new ReadMarkService((reader) => new PayloadReadMarks(reader), findPublishedSentenceId)
}

/**
 * The signed-in learner's read marks, as the reading page reads them (once
 * per request); null for a visitor, who has none.
 */
export const getReader = cache(async (): Promise<null | { findRead: (sentenceIds: number[]) => Promise<number[]> }> => {
  const session = await getSession()
  if (!session) return null
  const reader: Reader = actingUser(session)
  const marks = new PayloadReadMarks(reader)
  return { findRead: (sentenceIds) => marks.findRead(reader.id, sentenceIds) }
})
