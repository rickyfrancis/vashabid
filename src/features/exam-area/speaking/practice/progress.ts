import type { SpeakingCriterion, SpeakingGrade } from './grade'
import { gradedParts, type GradedPart } from './steps'

/** Below this many answers in a part, its numbers say too little. */
export const MIN_ANSWERS = 3

/** One answer the learner asked feedback for. `day` is when; the speed is null when too few words were heard. */
export interface ProgressEntry {
  day: string
  grade: null | SpeakingGrade
  part: GradedPart
  wordsPerMinute: null | number
}

export interface PartProgress {
  answers: number
  isEnough: boolean
  /** The points of the latest grade, criterion by criterion. */
  latest: { criteria: { criterion: SpeakingCriterion; max: number; points: number }[]; day: string } | null
  /** Words per minute, oldest first. */
  speed: { day: string; wordsPerMinute: number }[]
}

export type SpeakingResults = Record<GradedPart, PartProgress>

/** How the learner speaks in each part, from the answers and conversations (#155) they asked feedback for. */
export function speakingProgress(entries: readonly ProgressEntry[]): SpeakingResults {
  const byDay = [...entries].sort((a, b) => a.day.localeCompare(b.day))
  return Object.fromEntries(
    gradedParts.map((part) => {
      const own = byDay.filter((entry) => entry.part === part)
      const graded = own.filter(({ grade }) => grade && grade.zero !== 'too-short').at(-1)
      const progress: PartProgress = {
        answers: own.length,
        isEnough: own.length >= MIN_ANSWERS,
        latest: graded?.grade ? { criteria: graded.grade.criteria.map(({ criterion, max, points }) => ({ criterion, max, points })), day: graded.day } : null,
        speed: own.flatMap(({ day, wordsPerMinute }) => (wordsPerMinute === null ? [] : [{ day, wordsPerMinute }])),
      }
      return [part, progress]
    }),
  ) as SpeakingResults
}
