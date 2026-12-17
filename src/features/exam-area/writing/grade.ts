import { z } from 'zod'

import { areaLevel, levelAreaPoints, schreibenPoints, type ExamLevel, type SchreibenPoints } from '@/features/exam/scoring'

/** The official criteria for *Schreiben*, in their order. */
export const criteria = ['task', 'communication', 'correctness', 'vocabulary'] as const satisfies readonly (keyof SchreibenPoints)[]
export type Criterion = (typeof criteria)[number]

/** What the official criteria are called in German. */
export const germanCriteria: Record<Criterion, string> = {
  communication: 'Kommunikative Gestaltung',
  correctness: 'Korrektheit',
  task: 'Aufgabenbewältigung',
  vocabulary: 'Wortschatz',
}

/** The steps of the official scale and what each is worth. The AI names a step; only this table makes points of it. */
const pointsOf = { 'B1-good': 5, B1: 4, 'A2-good': 3, A2: 2, A1: 1, none: 0 } as const
export type CriterionLevel = keyof typeof pointsOf
export const criterionLevels = Object.keys(pointsOf) as [CriterionLevel, ...CriterionLevel[]]

export const importances = ['high', 'medium', 'low'] as const

/**
 * Whether the grades have been compared with known ratings (`pnpm exam:calibrate`). Until then a page calls them a
 * practice estimate.
 */
export const IS_CALIBRATED = false

/** A text as quotes are compared: one space for all white space, one kind of quotation mark, one way to write an umlaut. */
const comparable = (text: string) => text.normalize('NFC').replace(/[„“”"»«‟‚‘’'‹›`´]+/g, '"').replace(/\s+/g, ' ').trim()

const explained = z.object({
  english: z.string().trim().min(1).describe('In plain English, one or two sentences.'),
  german: z.string().trim().min(1).describe('The same in very simple German (A2).'),
})

/**
 * The form of the AI's answer about this letter. It names levels and never points. A quote that is not in the letter
 * makes the whole answer invalid, and the AI layer then asks for it once more.
 */
export function gradingSchema(letter: string) {
  const text = comparable(letter)
  const quote = z
    .string()
    .describe('Copied from the letter letter by letter, mistakes included. Not shortened, nothing added.')
    .refine((value) => /[\p{L}\p{N}]/u.test(value) && text.includes(comparable(value)), 'is not in the letter')
  const judged = z
    .object({
      quotes: z.array(quote).describe('One to three passages the level rests on. Empty only for the level none.'),
      reason: explained,
      level: z.enum(criterionLevels),
    })
    .refine(({ level, quotes }) => level === 'none' || quotes.length > 0, 'has no quote')

  return z.object({
    aboutTask: z.boolean().describe('False when the letter has no or hardly any connection with the situation of the task.'),
    task: judged,
    communication: judged,
    correctness: judged,
    vocabulary: judged,
    corrections: z
      .array(
        z.object({
          quote,
          better: z.string().trim().min(1).describe('The same passage in correct German, as the learner could write it.'),
          why: explained,
          importance: z.enum(importances),
        }),
      )
      .describe('At most ten.'),
  })
}

/** What is stored of a grading: what the AI judged, or why none was asked. Points are counted from it each time. */
export type Verdict = z.infer<ReturnType<typeof gradingSchema>>
export const tooShortVerdict = { tooShort: true } as const
export type StoredVerdict = typeof tooShortVerdict | Verdict

export interface Grade {
  corrections: Verdict['corrections']
  criteria: (Pick<Verdict[Criterion], 'quotes'> & { criterion: Criterion; level: CriterionLevel; points: number; reason: null | Verdict[Criterion]['reason'] })[]
  level: ExamLevel
  max: number
  points: number
  /** Why every criterion has 0 points, if one rule decides that. */
  zero: 'other-topic' | 'too-short' | null
}

/** The grade that follows from a verdict, by the official points (`src/features/exam/scoring.ts`). */
export function gradeOf(verdict: StoredVerdict): Grade {
  const zero = 'tooShort' in verdict ? 'too-short' : verdict.aboutTask ? null : 'other-topic'
  const judged = criteria.map((criterion) => {
    const { level, quotes, reason } = 'tooShort' in verdict ? { level: 'none' as const, quotes: [], reason: null } : verdict[criterion]
    const counted = zero ? 'none' : level
    return { criterion, level: counted, points: pointsOf[counted], quotes, reason }
  })
  const points = schreibenPoints(Object.fromEntries(judged.map(({ criterion, points }) => [criterion, points])) as SchreibenPoints)
  return {
    corrections: 'tooShort' in verdict ? [] : byImportance(verdict.corrections),
    criteria: judged,
    level: areaLevel('schreiben', points),
    max: levelAreaPoints.schreiben.max,
    points,
    zero,
  }
}

const byImportance = (corrections: Verdict['corrections']) =>
  corrections
    .filter(({ better, quote }) => comparable(better) !== comparable(quote))
    .sort((a, b) => importances.indexOf(a.importance) - importances.indexOf(b.importance))

export interface GradeComparison {
  change: number
  criteria: { change: number; criterion: Criterion; first: number; second: number }[]
}

export function compareGrades(first: Grade, second: Grade): GradeComparison {
  return {
    change: second.points - first.points,
    criteria: first.criteria.map(({ criterion, points }, index) => {
      const after = second.criteria[index].points
      return { change: after - points, criterion, first: points, second: after }
    }),
  }
}
