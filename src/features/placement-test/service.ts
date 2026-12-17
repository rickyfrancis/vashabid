import { z } from 'zod'

import { placementQuestion, type PlacementQuestion, type PlacementWord } from './placement-question'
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

/** Where wrong options come from: first words most like the one asked, then wider. */
const searches = [
  { limit: 30, sameType: true },
  { limit: 300, sameType: true },
  { limit: 30, sameType: false },
  { limit: 300, sameType: false },
] as const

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

  private async question(
    batch: number,
    asked: ReadonlyMap<number, PlacementWord>,
  ): Promise<PlacementQuestion | null> {
    const left = (await this.words.findBatchWords(batch)).filter(({ id }) => !asked.has(id))
    if (left.length === 0) return null
    // Another word written alike would look like the same question again.
    const headwords = new Set([...asked.values()].map(({ headword }) => headword))
    const unseen = left.filter(({ headword }) => !headwords.has(headword))
    const words = unseen.length > 0 ? unseen : left
    const word = words[Math.floor(this.random() * words.length)]

    for (const search of searches) {
      const question = placementQuestion(word, await this.words.findNear(word, search), this.random)
      if (question) return question
    }
    return null
  }
}
