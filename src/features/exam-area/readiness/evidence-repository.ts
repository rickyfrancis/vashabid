import 'server-only'

import { sql, type SQL } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import { levelAreaPoints } from '@/features/exam/scoring'
import type { ActingLearner } from '@/features/learning/repository'
import { kindOf } from '@/lib/error-kind'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { siteDay, type Day } from '../days'
import { numberedItems, sectionOf, type FormTask } from '../mock/rules'
import { gradeOf as spokenGradeOf, type StoredSpeakingVerdict } from '../speaking/practice/grade'
import { gradedParts, type GradedPart } from '../speaking/practice/steps'
import { gradeOf as letterGradeOf, type StoredVerdict } from '../writing/grade'
import type { StoredPersonPoints } from '../writing/person/points'
import type { Evidence } from './readiness'

interface Executor {
  execute(query: unknown): Promise<{ rows: Record<string, unknown>[] }>
}

const dayOf = (value: unknown): Day => siteDay(new Date(value as string))
const storedDayOf = (value: unknown): Day => new Date(value as string).toISOString().slice(0, 10)
const record = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {})

/** The points of a letter: a person's where they exist (#157), else the AI's grade; none for one too short to be read. */
function letterPoints(row: Record<string, unknown>): null | number {
  const person = row.person_points as null | StoredPersonPoints
  if (person) return Object.values(person.points).reduce((sum, points) => sum + points, 0)
  const verdict = row.verdict as null | StoredVerdict
  if (row.state !== 'done' || !verdict || 'tooShort' in verdict) return null
  return letterGradeOf(verdict).points
}

/**
 * What readiness (#161) is counted from, for one signed-in learner: every result of practice, mocks, papers, letters,
 * spoken parts and tests of "Leben in Deutschland", the oldest first, each saying whether it was a first attempt. It reads
 * points and right or wrong, never what was written or said.
 */
export class PayloadReadinessEvidence {
  private readonly learnerId: number

  constructor(
    learner: ActingLearner,
    private readonly payload: () => Promise<Payload> = getPayloadClient,
  ) {
    this.learnerId = Number(learner.id)
  }

  /** An error of Postgres can hold the values of a row: only its kind leaves. */
  private async rows(query: SQL): Promise<Record<string, unknown>[]> {
    try {
      return (await ((await this.payload()).db as unknown as { drizzle: Executor }).drizzle.execute(query)).rows
    } catch (error) {
      throw new Error(`The results for readiness could not be read (${kindOf(error)}).`)
    }
  }

  async evidence(): Promise<Evidence[]> {
    const own = sql`"learner_id" = ${this.learnerId}`
    const [attempts, letters, answers] = await Promise.all([
      this.rows(sql`SELECT "id", "kind", "part", "attempt_number", "day", "finished_at", "form_tasks", "results", "asked", "answers", "name", "schreiben", "sprechen"
        FROM "exam_attempts" WHERE ${own} AND "kind" IN ('items', 'mock', 'paper', 'lid') AND ("finished_at" IS NOT NULL OR "kind" = 'paper') ORDER BY "id"`),
      this.rows(sql`SELECT "mock_id", "round", "version", "state", "verdict", "person_points", "handed_in_at" FROM "exam_submissions"
        WHERE ${own} AND "handed_in_at" IS NOT NULL ORDER BY "handed_in_at", "id"`),
      this.rows(sql`SELECT a."mock_id", a."round", a."verdict", a."handed_in_at", t."part" FROM "exam_speaking_answers" a JOIN "exam_tasks" t ON t."id" = a."task_id"
        WHERE a.${own} AND a."state" = 'done' AND a."verdict" IS NOT NULL ORDER BY a."handed_in_at", a."id"`),
    ])
    const firstMocks = new Set(attempts.filter((row) => row.kind === 'mock' && Number(row.attempt_number) === 1).map((row) => Number(row.id)))
    /** A letter of a mock is a first attempt when the mock is; one of practice when it is the first version of the first round. */
    const isFirst = (row: Record<string, unknown>, practice: boolean) => (row.mock_id === null ? practice : firstMocks.has(Number(row.mock_id)))

    const evidence: Evidence[] = []
    const mocksWithLetter = new Set<number>()
    for (const row of letters) {
      const points = letterPoints(row)
      if (points === null) continue
      if (row.mock_id !== null) mocksWithLetter.add(Number(row.mock_id))
      const first = isFirst(row, Number(row.round) === 1 && Number(row.version) === 1)
      evidence.push({ area: 'schreiben', day: dayOf(row.handed_in_at), first, kind: 'letter', max: levelAreaPoints.schreiben.max, points })
    }
    for (const row of answers) {
      const part = row.part as GradedPart
      const verdict = row.verdict as StoredSpeakingVerdict
      if (!gradedParts.includes(part) || 'tooShort' in verdict) continue
      const { criteria } = spokenGradeOf(part, verdict)
      const sum = (key: 'max' | 'points') => criteria.reduce((total, each) => total + each[key], 0)
      evidence.push({ area: 'sprechen', day: dayOf(row.handed_in_at), first: isFirst(row, Number(row.round) === 1), kind: 'speaking', max: sum('max'), points: sum('points') })
    }

    const papersSeen = new Set<string>()
    for (const row of attempts) {
      const first = Number(row.attempt_number ?? 1) === 1
      if (row.kind === 'items') {
        const results = Object.values(record(row.results))
        const area = sectionOf(row.part as never)
        if ((area === 'hoeren' || area === 'lesen') && results.length > 0) {
          evidence.push({ area, day: dayOf(row.finished_at), first, kind: 'practice', max: results.length, points: results.filter((right) => right === true).length })
        }
      } else if (row.kind === 'mock') {
        evidence.push(...this.mockEvidence(row, first, mocksWithLetter.has(Number(row.id))))
      } else if (row.kind === 'paper') {
        // A paper names its form, if at all, by the name the learner gave: the same name again is a repeat.
        const name = typeof row.name === 'string' && row.name.trim() !== '' ? row.name.trim().toLowerCase() : null
        const isFirstPaper = name === null || !papersSeen.has(name)
        if (name !== null) papersSeen.add(name)
        for (const area of ['schreiben', 'sprechen'] as const) {
          if (row[area] !== null && row[area] !== undefined) {
            evidence.push({ area, day: storedDayOf(row.day), first: isFirstPaper, kind: 'paper', max: levelAreaPoints[area].max, points: Number(row[area]) })
          }
        }
      } else if (row.kind === 'lid') {
        const asked = Array.isArray(row.asked) ? row.asked : []
        const [given, keys] = [record(row.answers), record(row.results)]
        const right = asked.filter((_, index) => typeof given[index] === 'string' && given[index] === keys[index]).length
        if (asked.length > 0) evidence.push({ area: 'lid', day: dayOf(row.finished_at), first: true, kind: 'lid-test', max: asked.length, points: right })
      }
    }
    return evidence.map((each, order) => ({ each, order })).sort((a, b) => a.each.day.localeCompare(b.each.day) || a.order - b.order).map(({ each }) => each)
  }

  /** A closed mock: Hören and Lesen by their items, Schreiben and Sprechen as typed (a graded letter of it stands in for Schreiben). */
  private mockEvidence(row: Record<string, unknown>, first: boolean, hasLetter: boolean): Evidence[] {
    const day = storedDayOf(row.day)
    const results = row.results === null || row.results === undefined ? null : record(row.results)
    const evidence: Evidence[] = []
    if (results) {
      const numbered = numberedItems((row.form_tasks ?? []) as FormTask[])
      const parts = new Map(((row.form_tasks ?? []) as FormTask[]).map(({ id, part }) => [id, part]))
      for (const area of ['hoeren', 'lesen'] as const) {
        const own = numbered.filter(({ task }) => sectionOf(parts.get(task)!) === area)
        if (own.length > 0) evidence.push({ area, day, first, kind: 'mock', max: own.length, points: own.filter(({ number }) => results[number] === true).length })
      }
    }
    if (!hasLetter && row.schreiben !== null && row.schreiben !== undefined) {
      evidence.push({ area: 'schreiben', day, first, kind: 'mock', max: levelAreaPoints.schreiben.max, points: Number(row.schreiben) })
    }
    if (row.sprechen !== null && row.sprechen !== undefined) evidence.push({ area: 'sprechen', day, first, kind: 'mock', max: levelAreaPoints.sprechen.max, points: Number(row.sprechen) })
    return evidence
  }
}
