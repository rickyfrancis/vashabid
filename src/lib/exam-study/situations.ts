import { examTopicKeys, type ExamTopic } from '@/features/exam/parts'
import { studyRegisters, type StudyRegister } from '@/features/exam/study-types'
import { z } from 'zod'

/** A situation that the first step suggests: who is written to, why, and the four points of the task. */
export interface Candidate {
  points: string[]
  recipient: string
  register: StudyRegister
  situation: string
  topic: ExamTopic
}

/** The form of the answer of the first step. All keys are named, no tuple: `points` is a list of four. */
export const situationsSchema = z.object({
  candidates: z.array(
    z.object({
      topic: z.enum(examTopicKeys as [ExamTopic, ...ExamTopic[]]).describe('The exam topic the task belongs to.'),
      register: z.enum(studyRegisters).describe('How the writer addresses the recipient: formal (Sie, an office or a company), semi-formal (Sie, a person one knows) or informal (du).'),
      recipient: z.string().trim().min(1).describe('Who the letter is for, with an invented name, in German.'),
      situation: z.string().trim().min(1).describe('One to three German sentences that say where the learner is and whom to write to, as an exam task does.'),
      points: z.array(z.string().trim().min(1)).length(4).describe('The four points the letter must deal with, as short German noun phrases or questions.'),
    }),
  ),
})

/** Words of this length and more tell tasks apart; the rest (articles, *Sie*, *und*) are in every task. */
const MIN_WORD = 4
const BOILERPLATE = new Set(['schreiben'])
/** Of the words of the shorter situation, how many of the other's must be there for it to count as the same task. */
const SAME_TASK = 0.55

const wordsOf = (situation: string) =>
  new Set(
    situation
      .toLowerCase()
      .split(/[^\p{L}]+/u)
      .filter((word) => word.length >= MIN_WORD && !BOILERPLATE.has(word)),
  )

/** Whether two situations are the same task, in the same words or in other ones: most of the shorter one's words are in the other. */
export function isRepeat(a: string, b: string): boolean {
  const [first, second] = [wordsOf(a), wordsOf(b)]
  const shared = [...first].filter((word) => second.has(word)).length
  return shared / Math.max(1, Math.min(first.size, second.size)) >= SAME_TASK
}

export interface Dropped {
  reason: 'repeats a letter task' | 'repeats another candidate'
  situation: string
}

/**
 * How many tasks of each register to ask for: the exam asks mostly for formal letters. About 70 % formal, 20 % semi-formal and
 * 10 % informal, and at least one formal (10 tasks: 7, 2, 1).
 */
export function registerShares(count: number): Record<StudyRegister, number> {
  const informal = Math.round(count * 0.1)
  const semi = Math.round(count * 0.2)
  return { formal: count - informal - semi, informal, 'semi-formal': semi }
}

/**
 * The first `count` candidates that repeat neither a task of `taken` nor an earlier candidate, with the shares of the
 * registers of `registerShares`: a register that has too few candidates is filled from the others. In the order given. The
 * others that repeat are named with why.
 */
export function chooseCandidates(candidates: Candidate[], { count, taken }: { count: number; taken: readonly string[] }): { dropped: Dropped[]; kept: Candidate[] } {
  const fresh: Candidate[] = []
  const dropped: Dropped[] = []
  for (const candidate of candidates) {
    const { situation } = candidate
    if (taken.some((task) => isRepeat(task, situation))) dropped.push({ reason: 'repeats a letter task', situation })
    else if (fresh.some((other) => isRepeat(other.situation, situation))) dropped.push({ reason: 'repeats another candidate', situation })
    else fresh.push(candidate)
  }
  const room = registerShares(count)
  const chosen = new Set<Candidate>()
  for (const candidate of fresh) {
    if (room[candidate.register] > 0) {
      room[candidate.register] -= 1
      chosen.add(candidate)
    }
  }
  for (const candidate of fresh) if (chosen.size < count && !chosen.has(candidate)) chosen.add(candidate)
  return { dropped, kept: fresh.filter((candidate) => chosen.has(candidate)) }
}
