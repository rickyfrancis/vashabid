import { LearnerProfileRepository } from '@/features/auth/repository'
import { learningSetupSchema, type LearningSetup } from './options'

export interface LearningOptionsProfilesPort {
  findByUser(
    userId: number | string,
    options: { user: unknown },
  ): Promise<{ id: number | string } | null>
  updateLearningOptions(
    id: number | string,
    data: { learningOptions: LearningSetup['options']; startingBatch: number },
    options: { headers?: Headers; user: unknown },
  ): Promise<void>
}

export type SaveLearningOptionsResult =
  | { kind: 'invalid' }
  | { kind: 'success'; setup: LearningSetup }

/**
 * The settings page's write: a learner's learning options and starting batch
 * go to their profile, through the same hook-enforced path as onboarding.
 * The caller writes the visitor cookie with the returned setup either way, so
 * the choice survives a sign-out and works for visitors, like the support mode.
 */
export class LearningOptionsService {
  constructor(
    private readonly profiles: LearningOptionsProfilesPort = new LearnerProfileRepository(),
  ) {}

  async save(
    input: unknown,
    actor: { headers?: Headers; user: unknown; userId: number | string } | null,
  ): Promise<SaveLearningOptionsResult> {
    const parsed = learningSetupSchema.safeParse(input)
    if (!parsed.success) return { kind: 'invalid' }

    const setup = parsed.data
    if (actor?.user) {
      const profile = await this.profiles.findByUser(actor.userId, { user: actor.user })
      if (profile) {
        await this.profiles.updateLearningOptions(
          profile.id,
          { learningOptions: setup.options, startingBatch: setup.batch },
          { headers: actor.headers, user: actor.user },
        )
      }
    }

    return { kind: 'success', setup }
  }
}
