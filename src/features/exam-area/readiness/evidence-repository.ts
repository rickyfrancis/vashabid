import 'server-only'

import { sql, type SQL } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import { levelAreaPoints } from '@/features/exam/scoring'
import type { ExamKey } from '@/features/exams/registry'
import type { ActingLearner } from '@/features/learning/repository'
import { kindOf } from '@/lib/error-kind'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { siteDay, type Day } from '../days'
import { numberedItems, sectionOf, type FormTask } from '../mock/rules'
import { scoreOf } from '../sheets/check'
import { firstTries, teileOf, triedOn } from '../sheets/first-tries'
import { parseSheet } from '../sheets/stored'
import { gradeOf as spokenGradeOf, languageCriteria, type StoredSpeakingVerdict } from '../speaking/practice/grade'
import { gradedParts, type GradedPart } from '../speaking/practice/steps'
import { criteria as letterCriteria, gradeOf as letterGradeOf, pointsOf, type StoredVerdict } from '../writing/grade'
import { letterPoints, sheetLetterOf, writtenColumn, type SheetLetter } from '../writing/letter-points'
import type { StoredPersonPoints } from '../writing/person/points'
import type { EndedAttempt } from '../rehearsal'
import type { JudgedCriterion, MistakeSource, GrammarTopicLink } from './mistakes'
import type { Evidence } from './readiness'

interface Executor {
  execute(query: unknown): Promise<{ rows: Record<string, unknown>[] }>
}

const dayOf = (value: unknown): Day => siteDay(new Date(value as string))
/** A moment as text that sorts by time. */
const timeOf = (value: unknown): string => new Date(value as string).toISOString()
const storedDayOf = (value: unknown): Day => new Date(value as string).toISOString().slice(0, 10)
const record = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {})

/**
 * What readiness (#161) is counted from, for one signed-in learner: every result of practice, mocks, papers, letters,
 * spoken parts, answer sheets of tests from outside and tests of "Leben in Deutschland", the oldest first, each saying whether it was a first attempt. It reads
 * points and right or wrong, never what was written or said.
 */
export class PayloadReadinessEvidence {
  private readonly learnerId: number

  constructor(
    learner: ActingLearner,
    private readonly payload: () => Promise<Payload> = getPayloadClient,
    private readonly exam: ExamKey = 'dtz-b1',
    /** Attempts a page has handed in without storing them (#221): counted as they will be stored. */
    private readonly ended: ReadonlyMap<number, EndedAttempt> = new Map(),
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

  /** The exam's attempts, and the tests "Leben in Deutschland": the plan covers every exam the learner prepares for (#212). */
  private get attemptsOfExams(): SQL {
    return sql`"exam"::text = CASE WHEN "kind" = 'lid' THEN 'lid' ELSE ${this.exam}::text END`
  }

  /** Also the attempts that are only handed in in memory, which are not finished in the database. */
  private orEnded(finished: SQL): SQL {
    return this.ended.size === 0 ? finished : sql`(${finished} OR "id" IN (${sql.join([...this.ended.keys()].map((id) => sql`${id}`), sql`, `)}))`
  }

  /** A row of `exam_attempts`, with what the hand-in in memory gives it. */
  private handedIn = (row: Record<string, unknown>): Record<string, unknown> => {
    const end = this.ended.get(Number(row.id))
    return end ? { ...row, answers: end.answers, finished_at: end.finishedAt.toISOString(), results: end.results } : row
  }

  /** A letter written on an answer sheet (#260) counts nowhere while its sheet is left out (#259). */
  private ofCountedSheet(sheet: SQL): SQL {
    return sql`NOT EXISTS (SELECT 1 FROM "exam_attempts" x WHERE x."id" = ${sheet} AND x."sheet"->>'leftOut' = 'true')`
  }

  /** Answers name their exam by their task; one whose task is gone stays. */
  private ofExamTask(task: SQL): SQL {
    return sql`NOT EXISTS (SELECT 1 FROM "exam_tasks" x WHERE x."id" = ${task} AND x."exam"::text <> ${this.exam})`
  }

  async evidence(): Promise<Evidence[]> {
    const own = sql`"learner_id" = ${this.learnerId}`
    const [stored, letters, answers] = await Promise.all([
      // By day and the time of entry: a paper entered later for an earlier day is the first of its name.
      this.rows(sql`SELECT "id", "kind", "part", "attempt_number", "outside_test_id", "day", "finished_at", "created_at", "form_tasks", "results", "asked", "answers", "name", "schreiben", "sprechen", "sheet",
          (SELECT t."same_as" FROM "exam_outside_tests" t WHERE t."id" = "exam_attempts"."outside_test_id") AS "source_of_test"
        FROM "exam_attempts" WHERE ${own} AND ${this.attemptsOfExams} AND "kind" IN ('items', 'mock', 'paper', 'lid', 'sheet') AND ${this.orEnded(sql`("finished_at" IS NOT NULL OR "kind" = 'paper')`)} ORDER BY "day", "created_at", "id"`),
      this.rows(sql`SELECT "sheet_id", ${writtenColumn}, "mock_id", "round", "version", "state", "verdict", "person_points", "handed_in_at" FROM "exam_submissions"
        WHERE ${own} AND "handed_in_at" IS NOT NULL AND ${this.ofExamTask(sql`"exam_submissions"."task_id"`)} ORDER BY "handed_in_at", "id"`),
      this.rows(sql`SELECT a."mock_id", a."round", a."verdict", a."handed_in_at", t."part" FROM "exam_speaking_answers" a JOIN "exam_tasks" t ON t."id" = a."task_id"
        WHERE a.${own} AND t."exam"::text = ${this.exam} AND a."state" = 'done' AND a."verdict" IS NOT NULL ORDER BY a."handed_in_at", a."id"`),
    ])
    const attempts = stored.map(this.handedIn)
    const firstMocks = new Set(attempts.filter((row) => row.kind === 'mock' && Number(row.attempt_number) === 1).map((row) => Number(row.id)))
    /** A letter of a mock is a first attempt when the mock is; one of practice when it is the first version of the first round. */
    const isFirst = (row: Record<string, unknown>, practice: boolean) => (row.mock_id === null ? practice : firstMocks.has(Number(row.mock_id)))

    /** Each result with when it came, to put a day's results in the order of the clock. */
    const timed: { at: string; each: Evidence }[] = []
    const mocksWithLetter = new Set<number>()
    /** The letters of answer sheets count with their sheet. */
    const sheetLetters = new Map<number, SheetLetter>()
    for (const row of letters) {
      if (row.sheet_id !== null) {
        sheetLetters.set(Number(row.sheet_id), sheetLetterOf(row))
        continue
      }
      const points = letterPoints(row)
      if (points === null) continue
      if (row.mock_id !== null) mocksWithLetter.add(Number(row.mock_id))
      const first = isFirst(row, Number(row.round) === 1 && Number(row.version) === 1)
      timed.push({ at: timeOf(row.handed_in_at), each: { area: 'schreiben', day: dayOf(row.handed_in_at), first, kind: 'letter', max: levelAreaPoints.schreiben.max, points } })
    }
    /** The parts of Sprechen a mock had done alone, together: one sitting is one result. */
    const aloneOfMock = new Map<number, { max: number; points: number }>()
    for (const row of answers) {
      const part = row.part as GradedPart
      const verdict = row.verdict as StoredSpeakingVerdict
      if (!gradedParts.includes(part) || 'tooShort' in verdict) continue
      const { criteria } = spokenGradeOf(part, verdict)
      const sum = (key: 'max' | 'points') => criteria.reduce((total, each) => total + each[key], 0)
      if (row.mock_id !== null) {
        const sofar = aloneOfMock.get(Number(row.mock_id)) ?? { max: 0, points: 0 }
        aloneOfMock.set(Number(row.mock_id), { max: sofar.max + sum('max'), points: sofar.points + sum('points') })
        continue
      }
      timed.push({ at: timeOf(row.handed_in_at), each: { area: 'sprechen', day: dayOf(row.handed_in_at), first: Number(row.round) === 1, kind: 'speaking', max: sum('max'), points: sum('points') } })
    }

    /** The answer sheets, and which Teile of each were first tries: a sheet can have some and not others (#259). */
    const sheets = new Map(attempts.filter((row) => row.kind === 'sheet').map((row) => [Number(row.id), parseSheet(row.sheet)]))
    const triedFirst = firstTries(
      attempts
        .filter((row) => sheets.has(Number(row.id)))
        .map((row) => ({ finishedAt: new Date(row.finished_at as string), id: Number(row.id), parts: triedOn(sheets.get(Number(row.id))!.parts, sheetLetters.get(Number(row.id))?.written === true), source: String(row.source_of_test) })),
    )

    const papersSeen = new Set<string>()
    for (const row of attempts) {
      const first = Number(row.attempt_number ?? 1) === 1
      const at = timeOf(row.finished_at ?? row.created_at)
      if (row.kind === 'items') {
        const results = Object.values(record(row.results))
        const area = sectionOf(row.part as never)
        if ((area === 'hoeren' || area === 'lesen') && results.length > 0) {
          timed.push({ at, each: { area, day: dayOf(row.finished_at), first, kind: 'practice', max: results.length, points: results.filter((right) => right === true).length } })
        }
      } else if (row.kind === 'mock') {
        const id = Number(row.id)
        timed.push(...this.mockEvidence(row, first, mocksWithLetter.has(id), aloneOfMock.get(id) ?? null).map((each) => ({ at, each })))
      } else if (row.kind === 'paper') {
        // A paper names its form, if at all, by the name the learner gave: the same name again is a repeat.
        const name = typeof row.name === 'string' && row.name.trim() !== '' ? row.name.trim().toLowerCase() : null
        const isFirstPaper = name === null || !papersSeen.has(name)
        if (name !== null) papersSeen.add(name)
        for (const area of ['schreiben', 'sprechen'] as const) {
          if (row[area] !== null && row[area] !== undefined) {
            timed.push({ at, each: { area, day: storedDayOf(row.day), first: isFirstPaper, kind: 'paper', max: levelAreaPoints[area].max, points: Number(row[area]) } })
          }
        }
      } else if (row.kind === 'sheet') {
        // A finished answer sheet (#259): Hören and Lesen each by their own questions, of the Teile tried for the first
        // time where the area has any. An area with none is a repeat as a whole. A sheet left out says nothing.
        const sheet = sheets.get(Number(row.id))!
        if (sheet.leftOut) continue
        const results = record(row.results) as Record<string, boolean>
        const tried = triedFirst.get(Number(row.id))!
        const fresh = scoreOf(teileOf(tried), results).areas
        for (const whole of scoreOf(sheet.parts, results).areas) {
          const counted = fresh.find(({ area }) => area === whole.area)
          const { area, right, total } = counted ?? whole
          timed.push({ at, each: { area, day: storedDayOf(row.day), first: counted !== undefined, kind: 'sheet', max: total, points: right } })
        }
        // Its letter (#260), in Schreiben's own points.
        const points = sheetLetters.get(Number(row.id))?.points ?? null
        if (points !== null) timed.push({ at, each: { area: 'schreiben', day: storedDayOf(row.day), first: tried.includes('schreiben'), kind: 'sheet', max: levelAreaPoints.schreiben.max, points } })
      } else if (row.kind === 'lid') {
        const asked = Array.isArray(row.asked) ? row.asked : []
        const [given, keys] = [record(row.answers), record(row.results)]
        const right = asked.filter((_, index) => typeof given[index] === 'string' && given[index] === keys[index]).length
        if (asked.length > 0) timed.push({ at, each: { area: 'lid', day: dayOf(row.finished_at), first: true, kind: 'lid-test', max: asked.length, points: right } })
      }
    }
    return timed.sort((a, b) => a.each.day.localeCompare(b.each.day) || a.at.localeCompare(b.at)).map(({ each }) => each)
  }

  /**
   * A closed mock: Hören and Lesen by their items, Schreiben and Sprechen as typed. A graded letter of it stands in for
   * Schreiben; without typed points of Sprechen, its parts done alone are its one result of Sprechen.
   */
  private mockEvidence(row: Record<string, unknown>, first: boolean, hasLetter: boolean, alone: null | { max: number; points: number }): Evidence[] {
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
    else if (alone && alone.max > 0) evidence.push({ area: 'sprechen', day, first, kind: 'mock', ...alone })
    return evidence
  }

  /**
   * What frequent mistakes are counted from, since then: the grammar topics of the corrections of letters and of wrong
   * items (published topics only), the criteria of graded letters and spoken parts, and the mistake cards by topic.
   */
  async mistakes(since: Date): Promise<{ criteria: JudgedCriterion[]; mistakeCards: Map<string, number>; topics: { source: MistakeSource; topic: GrammarTopicLink }[] }> {
    const own = sql`"learner_id" = ${this.learnerId}`
    const from = sql`${since.toISOString()}::timestamptz`
    const published = sql`g."_status" = 'published' AND g."lifecycle_status" = 'active'`
    const [letterTopics, letters, answers, attempts, cards] = await Promise.all([
      this.rows(sql`SELECT g."name", g."slug" FROM "exam_submissions" s CROSS JOIN LATERAL jsonb_array_elements(COALESCE(s."correction_topics", '[]'::jsonb)) AS t(topic)
        JOIN "grammar_topics" g ON jsonb_typeof(t.topic) = 'number' AND g."id" = (t.topic)::int
        WHERE s.${own} AND ${this.ofExamTask(sql`s."task_id"`)} AND ${this.ofCountedSheet(sql`s."sheet_id"`)} AND s."handed_in_at" >= ${from} AND ${published} ORDER BY s."handed_in_at", s."id"`),
      this.rows(sql`SELECT "state", "verdict", "person_points" FROM "exam_submissions" WHERE ${own} AND ${this.ofExamTask(sql`"exam_submissions"."task_id"`)} AND ${this.ofCountedSheet(sql`"exam_submissions"."sheet_id"`)} AND "handed_in_at" >= ${from} ORDER BY "handed_in_at", "id"`),
      this.rows(sql`SELECT a."verdict", t."part" FROM "exam_speaking_answers" a JOIN "exam_tasks" t ON t."id" = a."task_id"
        WHERE a.${own} AND t."exam"::text = ${this.exam} AND a."state" = 'done' AND a."verdict" IS NOT NULL AND a."handed_in_at" >= ${from} ORDER BY a."handed_in_at", a."id"`),
      this.rows(sql`SELECT "id", "kind", "task_id", "form_tasks", "results", "finished_at" FROM "exam_attempts"
        WHERE ${own} AND "exam" = ${this.exam} AND "kind" IN ('items', 'mock') AND ${this.orEnded(sql`("finished_at" >= ${from} AND "results" IS NOT NULL)`)} ORDER BY "finished_at", "id"`),
      this.rows(sql`SELECT g."slug", count(*)::int AS "cards" FROM "review_cards" c JOIN "grammar_topics" g ON g."id" = c."mistake_topic_id"
        WHERE c.${own} AND c."card_type" = 'mistake' AND ${published} GROUP BY g."slug"`),
    ])

    const criteria: JudgedCriterion[] = []
    for (const row of letters) {
      const person = row.person_points as null | StoredPersonPoints
      const verdict = row.verdict as null | StoredVerdict
      if (person) for (const criterion of letterCriteria) criteria.push({ area: 'schreiben', belowB1: person.points[criterion] < pointsOf.B1, criterion })
      else if (row.state === 'done' && verdict && !('tooShort' in verdict)) {
        for (const { criterion, level } of letterGradeOf(verdict).criteria) criteria.push({ area: 'schreiben', belowB1: pointsOf[level] < pointsOf.B1, criterion })
      }
    }
    for (const row of answers) {
      const verdict = row.verdict as StoredSpeakingVerdict
      if (!gradedParts.includes(row.part as GradedPart) || 'tooShort' in verdict) continue
      for (const { criterion, level } of spokenGradeOf(row.part as GradedPart, verdict).criteria) {
        if ((languageCriteria as readonly string[]).includes(criterion)) criteria.push({ area: 'sprechen', belowB1: pointsOf[level] < pointsOf.B1, criterion })
      }
    }

    // Wrong items, by their task and place in it; a mock numbers its items through the form.
    const wrong: { index: number; task: number }[] = []
    for (const row of attempts.map(this.handedIn)) {
      // One ended in memory may lie before the days that are looked at.
      if (new Date(row.finished_at as string) < since) continue
      const results = record(row.results)
      if (row.kind === 'items' && row.task_id !== null) {
        for (const [index, right] of Object.entries(results)) if (right === false) wrong.push({ index: Number(index), task: Number(row.task_id) })
      } else if (row.kind === 'mock') {
        for (const { index, number, task } of numberedItems((row.form_tasks ?? []) as FormTask[])) if (results[number] !== true) wrong.push({ index, task })
      }
    }
    return {
      criteria,
      mistakeCards: new Map(cards.map((row) => [String(row.slug), Number(row.cards)])),
      topics: [
        ...letterTopics.map((row) => ({ source: 'letter' as const, topic: { name: String(row.name), slug: String(row.slug) } })),
        ...(await this.itemTopics(wrong)).map((topic) => ({ source: 'item' as const, topic })),
      ],
    }
  }

  /** The published grammar topics the items name, one for each item that has one. */
  private async itemTopics(wrong: readonly { index: number; task: number }[]): Promise<GrammarTopicLink[]> {
    if (wrong.length === 0) return []
    const tasks = sql.join([...new Set(wrong.map(({ task }) => task))].map((task) => sql`${task}`), sql`, `)
    // An item's place is its rank among its task's items: the order of a stored array may have gaps.
    const rows = await this.rows(sql`SELECT i."task", i."place", g."name", g."slug" FROM (
        SELECT "_parent_id" AS "task", "grammar_topic", (ROW_NUMBER() OVER (PARTITION BY "_parent_id" ORDER BY "_order") - 1)::int AS "place"
        FROM "exam_tasks_items" WHERE "_parent_id" IN (${tasks})
      ) i JOIN "grammar_topics" g ON g."import_key" = i."grammar_topic" AND g."_status" = 'published' AND g."lifecycle_status" = 'active'`)
    const topicAt = new Map(rows.map((row) => [`${Number(row.task)} ${Number(row.place)}`, { name: String(row.name), slug: String(row.slug) }]))
    return wrong.flatMap(({ index, task }) => topicAt.get(`${task} ${index}`) ?? [])
  }
}
