import { z } from 'zod'

import { sprechenCriteria } from '@/features/exam/scoring'
import { criterionLevels, isPassageOf, pointsOf, type CriterionLevel } from '../../writing/grade'
import type { RecordedPart } from './steps'

/** The steps of each part whose task completion is graded, with their most points (`sprechenCriteria`). */
export const gradedStages = { 'sprechen-1': ['1A', '1B'], 'sprechen-2': ['2A', '2B'] } as const satisfies Record<RecordedPart, readonly (keyof typeof sprechenCriteria)[]>
export type GradedStage = (typeof gradedStages)[RecordedPart][number]

/**
 * The criteria of the whole *Sprechen* that a part is graded in too. Pronunciation is not: a transcript can't judge an
 * accent (ADR 0011).
 */
export const languageCriteria = ['fluency', 'correctness', 'vocabulary'] as const
export type LanguageCriterion = (typeof languageCriteria)[number]
export type SpeakingCriterion = GradedStage | LanguageCriterion

/** What the official criteria are called in German. */
export const germanSpeakingCriteria: Record<LanguageCriterion, string> = {
  correctness: 'Korrektheit',
  fluency: 'Flüssigkeit',
  vocabulary: 'Wortschatz',
}

const explained = z.object({
  english: z.string().trim().min(1).describe('In plain English, one or two sentences.'),
  german: z.string().trim().min(1).describe('The same in very simple German (A2).'),
})

/**
 * The form of the AI's answer about a spoken answer, whose confirmed transcript is `transcript`. It names levels and
 * never points. A quote that is not in the transcript makes the whole answer invalid, and the AI layer then asks for it
 * once more.
 */
export function gradingSchema(part: RecordedPart, transcript: string) {
  const quote = z
    .string()
    .describe('Copied from the transcript letter by letter, mistakes included: whole words, at least two, or a whole line that has only one.')
    .refine(isPassageOf(transcript), 'is not a passage of the transcript')
  const judged = z
    .object({
      quotes: z.array(quote).describe('One to three passages the level rests on. Empty only for the level none.'),
      reason: explained,
      level: z.enum(criterionLevels),
    })
    .refine(({ level, quotes }) => level === 'none' || quotes.length > 0, 'has no quote')
  const [first, second] = gradedStages[part]
  const better = z.object({
    quote,
    better: z.string().trim().min(1).describe('The same sentence as a learner at B1 would say it: simple, spoken German.'),
    why: explained,
  })

  return z.object({
    aboutTask: z.boolean().describe('False when the answers have no or hardly any connection with the questions.'),
    tasks: z.object({ [first]: judged, [second]: judged } as Record<GradedStage, typeof judged>),
    fluency: judged,
    correctness: judged,
    vocabulary: judged,
    mistakes: z.array(better).describe('Grammar mistakes in the transcript, at most ten.'),
    better: z.array(better).max(3).describe('Three of the learner\'s own sentences, said better.'),
  })
}

/** What is stored of a grading: what the AI judged, or why none was asked. Points are counted from it each time. */
export type SpeakingVerdict = z.infer<ReturnType<typeof gradingSchema>>
export const tooShortVerdict = { tooShort: true } as const
export type StoredSpeakingVerdict = SpeakingVerdict | typeof tooShortVerdict

type Judged = SpeakingVerdict['fluency']
export type BetterSentence = SpeakingVerdict['better'][number]

export interface SpeakingGrade {
  /** Better ways to say three of the learner's sentences, each to be said again. */
  better: BetterSentence[]
  criteria: (Pick<Judged, 'quotes'> & { criterion: SpeakingCriterion; level: CriterionLevel; max: number; points: number; reason: Judged['reason'] | null })[]
  /** Grammar mistakes found in the transcript: some may have been corrected by the transcription. */
  mistakes: BetterSentence[]
  /** Why every criterion has 0 points, if one rule decides that. */
  zero: 'other-topic' | 'too-short' | null
}

/** The grade that follows from a verdict, by the official points: a level is worth its share of the criterion's most points. */
export function gradeOf(part: RecordedPart, verdict: StoredSpeakingVerdict): SpeakingGrade {
  const zero = 'tooShort' in verdict ? 'too-short' : verdict.aboutTask ? null : 'other-topic'
  const judgedOf = (criterion: SpeakingCriterion): Judged | null => {
    if ('tooShort' in verdict) return null
    return (languageCriteria as readonly string[]).includes(criterion) ? verdict[criterion as LanguageCriterion] : verdict.tasks[criterion as GradedStage]
  }
  const criteria = [...gradedStages[part], ...languageCriteria].map((criterion) => {
    const judged = judgedOf(criterion)
    const level = zero || !judged ? 'none' : judged.level
    const max = sprechenCriteria[criterion]
    return { criterion, level, max, points: (max * pointsOf[level]) / pointsOf['B1-good'], quotes: judged?.quotes ?? [], reason: judged?.reason ?? null }
  })
  return {
    better: 'tooShort' in verdict ? [] : verdict.better,
    criteria,
    mistakes: 'tooShort' in verdict ? [] : verdict.mistakes,
    zero,
  }
}
