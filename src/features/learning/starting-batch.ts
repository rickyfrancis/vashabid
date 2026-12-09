/** Applies a learner's starting batch to their vocabulary (onboarding and settings). */
export interface StartingBatchPort {
  apply(user: unknown, startingBatch: number): Promise<void>
}

/**
 * The Payload-backed starting batch. The engine and its repositories load on
 * first use, so the services that hold this default stay light to import.
 */
export const payloadStartingBatch: StartingBatchPort = {
  async apply(user, startingBatch) {
    const [{ LearningEngine }, repositories, { PayloadReviewCards }] = await Promise.all([
      import('./engine'),
      import('./repository'),
      import('./review-repository'),
    ])
    const learner = user as { id: number | string }
    const engine = new LearningEngine({
      content: new repositories.PayloadContentIndex(),
      reviews: new PayloadReviewCards(learner),
      vocabulary: new repositories.PayloadVocabularyRepository(learner),
    })
    await engine.applyStartingBatch(learner.id, startingBatch, new Date())
  },
}
