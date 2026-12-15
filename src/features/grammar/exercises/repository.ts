import type { GrammarExercise } from '@payload-types'

import { exerciseCreditSelect } from '@/features/credits/view-model'
import { findPublished } from '@/lib/payload'

export class GrammarExerciseRepository {
  constructor(private readonly find = findPublished) {}

  /** A topic's published, active exercises in their order: only what the player needs. */
  async findPublishedByTopicID(topicID: number): Promise<GrammarExercise[]> {
    const { docs } = await this.find('grammar-exercises', {
      depth: 0,
      pagination: false,
      select: {
        answers: true,
        cefrLevel: true,
        exerciseType: true,
        grading: true,
        hint: true,
        instructions: true,
        options: true,
        order: true,
        prompt: true,
        set: true,
        ...exerciseCreditSelect,
      },
      sort: ['order'],
      where: { topic: { equals: topicID } },
    })

    return docs as GrammarExercise[]
  }
}
