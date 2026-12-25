import 'server-only'

import type { Payload, Where } from 'payload'

import { getPayloadClient } from '@/lib/payload/getPayload'
import { endOfSiteDay, startOfSiteDay, type Day } from './days'
import { finishedByLearner, type GivenAnswers } from './item-tasks/rules'
import type { PlanTarget } from './today-service'
import { examPath } from '@/features/exams/paths'

/**
 * The tasks a learner finished that day, as the plan's entries lead to them (#170): for a plan that begins after them.
 * The rule is that of the tick at the time: the learner's own hand-in with an answer, nothing handed in by the clock, and
 * nothing of a mock exam.
 */
export async function finishedOn(learner: { id: number | string }, day: Day, payload: () => Promise<Payload> = getPayloadClient): Promise<PlanTarget[]> {
  const client = await payload()
  const during = (field: string): Where[] => [{ [field]: { greater_than_equal: startOfSiteDay(day).toISOString() } }, { [field]: { less_than_equal: endOfSiteDay(day).toISOString() } }]
  const own: Where = { learner: { equals: learner.id } }
  const [attempts, speaking, letters, marks] = await Promise.all([
    client.find({ collection: 'exam-attempts', depth: 0, pagination: false, where: { and: [own, { or: [{ and: [{ exam: { equals: 'dtz-b1' } }, { kind: { equals: 'items' } }] }, { and: [{ exam: { equals: 'lid' } }, { kind: { equals: 'lid' } }] }] }, ...during('finishedAt')] } }),
    // A speaking task has no end of its own: its row is kept for the day.
    client.find({ collection: 'exam-attempts', depth: 0, pagination: false, where: { and: [own, { exam: { equals: 'dtz-b1' } }, { kind: { equals: 'speaking' } }, ...during('day')] } }),
    client.find({ collection: 'exam-submissions', depth: 0, pagination: false, where: { and: [own, { 'task.exam': { equals: 'dtz-b1' } }, { mock: { exists: false } }, ...during('handedInAt')] } }),
    client.find({ collection: 'grammar-done-marks', depth: 0, pagination: false, where: { and: [own, { done: { equals: true } }, ...during('updatedAt')] } }),
  ])

  const found: PlanTarget[] = []
  for (const { answers, deadline, finishedAt, kind, part, task } of attempts.docs) {
    if (!finishedByLearner((answers ?? {}) as GivenAnswers, deadline ? new Date(deadline) : null, new Date(finishedAt!))) continue
    if (kind === 'lid') found.push({ href: examPath('lid'), kind: 'lid' })
    else if (task && part?.startsWith('lesen')) found.push({ href: examPath('dtz-b1', 'practise', 'reading', Number(task)), kind: 'lesen' })
    else if (task && part?.startsWith('hoeren')) found.push({ href: examPath('dtz-b1', 'practise', 'listening', Number(task)), kind: 'hoeren' })
  }
  for (const { task } of speaking.docs) if (task) found.push({ href: examPath('dtz-b1', 'practise', 'speaking', Number(task)), kind: 'speaking' })
  for (const { task } of letters.docs) if (task) found.push({ href: examPath('dtz-b1', 'practise', 'writing', Number(task)), kind: 'writing' })
  // The mark's topic comes as its id only.
  if (marks.docs.length > 0) {
    const topics = await client.find({ collection: 'grammar-topics', depth: 0, pagination: false, where: { id: { in: marks.docs.map(({ topic }) => Number(topic)) } } })
    for (const { slug } of topics.docs) found.push({ href: `/grammar/${slug}`, kind: 'grammar' })
  }
  return found
}
