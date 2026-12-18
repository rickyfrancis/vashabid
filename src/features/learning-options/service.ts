import { z } from 'zod'

import { LearnerProfileRepository } from '@/features/auth/repository'
import {
  payloadStartingBatch,
  type StartingBatchPort,
} from '@/features/learning/starting-batch'
import { dailyNewWordLimitSchema, learningSetupSchema, type LearningSetup } from './options'
import { examPhrasePurposes } from '@/features/exam/phrases'
import { dailyNewPhraseCardLimitSchema, reviewCardOptionsInputSchema, type ReviewCardOptionsInput } from './review-card-options'

/**
 * The settings form: the learning setup, and for a learner the daily
 * new-word limit, the review card options (#88) and the gender images (#86).
 */
const settingsSchema = learningSetupSchema.extend({
  dailyNewWordLimit: dailyNewWordLimitSchema.optional(),
  genderImages: z.boolean().optional(),
  reviewCards: reviewCardOptionsInputSchema.optional(),
  /** Phrase cards (#147), only from an account with the exam area. */
  examCards: z.object({ dailyNewPhraseCardLimit: dailyNewPhraseCardLimitSchema, phrasePurposesOff: z.array(z.enum(examPhrasePurposes)) }).optional(),
})

export interface LearningOptionsProfilesPort {
  findByUser(
    userId: number | string,
    options: { user: unknown },
  ): Promise<{ id: number | string } | null>
  updateLearningOptions(
    id: number | string,
    data: Partial<ReviewCardOptionsInput> & {
      dailyNewPhraseCardLimit?: number
      dailyNewWordLimit?: number
      phrasePurposesOff?: string[]
      genderImages?: boolean
      learningOptions: LearningSetup['options']
      startingBatch: number
    },
    options: { headers?: Headers; user: unknown },
  ): Promise<void>
}

export type SaveLearningOptionsResult =
  | { kind: 'invalid' }
  | { kind: 'success'; setup: LearningSetup }

/**
 * The settings page's write: a learner's learning options, starting batch and
 * daily new-word limit go to their profile (and the starting batch to their
 * vocabulary), through the same hook-enforced path as onboarding.
 * The caller writes the visitor cookie with the returned setup either way, so
 * the choice survives a sign-out and works for visitors, like the support mode.
 */
export class LearningOptionsService {
  constructor(
    private readonly profiles: LearningOptionsProfilesPort = new LearnerProfileRepository(),
    private readonly startingBatch: StartingBatchPort = payloadStartingBatch,
  ) {}

  async save(
    input: unknown,
    actor: { headers?: Headers; user: unknown; userId: number | string } | null,
  ): Promise<SaveLearningOptionsResult> {
    const parsed = settingsSchema.safeParse(input)
    if (!parsed.success) return { kind: 'invalid' }

    const { dailyNewWordLimit, examCards, genderImages, reviewCards, ...setup } = parsed.data
    if (actor?.user) {
      const profile = await this.profiles.findByUser(actor.userId, { user: actor.user })
      if (profile) {
        await this.profiles.updateLearningOptions(
          profile.id,
          {
            ...(dailyNewWordLimit === undefined ? {} : { dailyNewWordLimit }),
            ...(genderImages === undefined ? {} : { genderImages }),
            // A cap left out (its field disabled) keeps the stored one.
            ...(reviewCards === undefined ? {} : reviewCards),
            ...(examCards === undefined ? {} : examCards),
            learningOptions: setup.options,
            startingBatch: setup.batch,
          },
          { headers: actor.headers, user: actor.user },
        )
        // A changed starting batch adds the newly covered batches; nothing is removed.
        await this.startingBatch.apply(actor.user, setup.batch)
      }
    }

    return { kind: 'success', setup }
  }
}
