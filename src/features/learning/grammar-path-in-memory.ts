import type {
  ExerciseAttempt,
  GrammarIndexPort,
  GrammarIndexTopic,
  GrammarProgressPort,
  StoredExerciseResult,
  TopicId,
} from './grammar-path-types'
import type { LearnerId } from './types'

/** The grammar index of the grammar path's tests. */
export class InMemoryGrammarIndex implements GrammarIndexPort {
  constructor(private readonly topics: GrammarIndexTopic[]) {}

  async findTopics(): Promise<GrammarIndexTopic[]> {
    return structuredClone(this.topics)
  }
}

/** Exercise results (with each attempt) and done marks, in memory. */
export class InMemoryGrammarProgress implements GrammarProgressPort {
  private readonly results = new Map<string, StoredExerciseResult[]>()
  private readonly attempts = new Map<string, { at: Date; attempt: ExerciseAttempt }[]>()
  private readonly marks = new Map<string, Set<string>>()

  async findResults(learnerId: LearnerId): Promise<StoredExerciseResult[]> {
    return structuredClone(this.results.get(String(learnerId)) ?? [])
  }

  async findDoneMarks(learnerId: LearnerId): Promise<TopicId[]> {
    return [...(this.marks.get(String(learnerId)) ?? [])].map((id) => (/^\d+$/.test(id) ? Number(id) : id))
  }

  async saveAttempt(learnerId: LearnerId, attempt: ExerciseAttempt, at: Date): Promise<void> {
    const key = String(learnerId)
    const list = this.results.get(key) ?? []
    const previous = list.find((result) => String(result.exerciseId) === String(attempt.exerciseId))
    // As the database does: only an answer at least as new as the stored one becomes the latest result.
    const newer = !previous || previous.answeredAt <= at
    const latest: StoredExerciseResult = {
      ...(newer
        ? { answeredAt: at, correct: attempt.grading === 'exact' ? attempt.correct : null, grading: attempt.grading }
        : { answeredAt: previous.answeredAt, correct: previous.correct, grading: previous.grading }),
      attempts: (previous?.attempts ?? 0) + 1,
      exerciseId: attempt.exerciseId,
    }
    this.results.set(key, [...list.filter((result) => result !== previous), latest])
    this.attempts.set(key, [...(this.attempts.get(key) ?? []), structuredClone({ at, attempt })])
  }

  async setDoneMark(learnerId: LearnerId, topicId: TopicId, done: boolean): Promise<void> {
    const key = String(learnerId)
    const marks = this.marks.get(key) ?? new Set<string>()
    if (done) marks.add(String(topicId))
    else marks.delete(String(topicId))
    this.marks.set(key, marks)
  }

  /** Every attempt the learner made, oldest first (tests only). */
  attemptsOf(learnerId: LearnerId): { at: Date; attempt: ExerciseAttempt }[] {
    return structuredClone(this.attempts.get(String(learnerId)) ?? [])
  }
}
