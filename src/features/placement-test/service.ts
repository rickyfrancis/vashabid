import { z } from 'zod'

import { placementChoice, shuffled, type PlacementQuestion, type PlacementWord } from './placement-question'
import { MAX_PLACEMENT_QUESTIONS, nextPlacementStep } from './placement-test'
import type { PlacementTestResult, PlacementWordsPort } from './types'

/** The longest option is far shorter. */
const MAX_CHOICE_LENGTH = 300

/** Postgres' largest integer: a longer number is no word's id. */
const MAX_WORD_ID = 2_147_483_647

const inputSchema = z.object({
  answers: z
    .array(
      z.object({
        choice: z.string().max(MAX_CHOICE_LENGTH).nullable(),
        wordId: z.number().int().positive().max(MAX_WORD_ID),
      }),
    )
    .max(MAX_PLACEMENT_QUESTIONS)
    .refine((answers) => new Set(answers.map(({ wordId }) => wordId)).size === answers.length),
  stopped: z.boolean().optional(),
})

/** How many of the nearest words wrong options come from: first those most like the one asked, then more. */
const nearest = [30, 300] as const

/**
 * One step of the placement test. The browser sends every answer given so far
 * and the server checks them anew each time, so nothing is stored; answers
 * the test could not have led to are refused.
 */
export class PlacementTestService {
  constructor(
    private readonly words: PlacementWordsPort,
    private readonly random: () => number = Math.random,
  ) {}

  async next(input: unknown): Promise<PlacementTestResult> {
    const parsed = inputSchema.safeParse(input)
    if (!parsed.success) return { kind: 'invalid' }
    const { answers: given, stopped } = parsed.data

    const [batches, answered] = await Promise.all([
      this.words.findBatches(),
      this.words.findByIds(given.map(({ wordId }) => wordId)),
    ])
    const byId = new Map(answered.map((word) => [word.id, word]))
    const answers = given.flatMap(({ choice, wordId }) => {
      const word = byId.get(wordId)
      if (!word) return []
      return { batch: word.batch, right: choice !== null && word.meanings.includes(choice) }
    })
    if (answers.length < given.length) return { kind: 'invalid' }

    const step = nextPlacementStep({ answers, batches, stopped })
    if (step.kind === 'ask') {
      const question = await this.question(step.batch, byId)
      if (question) return { kind: 'question', number: answers.length + 1, question }
    }
    // Too few words for a question: the answers so far have to do.
    const end = step.kind === 'ask' ? nextPlacementStep({ answers, batches, stopped: true }) : step
    return end.kind === 'suggest'
      ? { batch: end.batch, kind: 'suggestion', wordsBefore: end.wordsBefore }
      : { kind: 'invalid' }
  }

  /**
   * A question about any word the batch has left. Wrong options of another part
   * of speech would give the answer away, so a word with too few of its own
   * (nicht) is passed over for another. It still counts as a word to ask, and
   * once only such words are left, they are asked with options of any kind.
   */
  private async question(
    batch: number,
    asked: ReadonlyMap<number, PlacementWord>,
  ): Promise<PlacementQuestion | null> {
    const left = (await this.words.findBatchWords(batch)).filter(({ id }) => !asked.has(id))
    // Another word written alike would look like the same question again: those come last.
    const headwords = new Set([...asked.values()].map(({ headword }) => headword))
    const words = shuffled(left, this.random).sort(
      (one, other) => Number(headwords.has(one.headword)) - Number(headwords.has(other.headword)),
    )

    for (const sameType of [true, false]) {
      for (const word of words) {
        const question = await questionNear(this.words, word, { sameType }, this.random)
        if (question) return question
      }
    }
    return null
  }
}

/**
 * A question about one word, with wrong options from the words nearest in
 * rank: first those most like it, then more. Null when they are too few. The
 * quick check of the exam words (#145) asks with two wrong options.
 */
export async function questionNear(
  words: Pick<PlacementWordsPort, 'findNear'>,
  word: PlacementWord,
  how: { sameType: boolean; wrongOptions?: number },
  random: () => number,
): Promise<PlacementQuestion | null> {
  const chosen = await choiceNear(words, word, how, random)
  return chosen && { headword: word.headword, options: chosen.map(({ meanings }) => meanings[0]), wordId: word.id }
}

/** The words of `questionNear`'s options, in the order shown: for a question that shows them another way. */
export async function choiceNear(
  words: Pick<PlacementWordsPort, 'findNear'>,
  word: PlacementWord,
  { sameType, wrongOptions }: { sameType: boolean; wrongOptions?: number },
  random: () => number,
): Promise<PlacementWord[] | null> {
  for (const limit of nearest) {
    const chosen = placementChoice(word, await words.findNear(word, { limit, sameType }), random, wrongOptions)
    if (chosen) return chosen
  }
  return null
}
