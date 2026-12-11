import type { LearnerState } from './engine'
import type {
  ExerciseAttempt,
  ExerciseId,
  GrammarIndexPort,
  GrammarIndexTopic,
  GrammarProgressPort,
  StoredExerciseResult,
  TopicId,
} from './grammar-path-types'
import type { LearnerId, WordId } from './types'

/** How many sentences labelled with a topic a learner must be able to read for it to be ready (spec #15). */
export const READY_SENTENCES = 10

/** The share of a topic's exact-graded exercises that must be right for it to be done (spec #15): 80%, as a fraction. */
export const DONE_SHARE = { denominator: 5, numerator: 4 } as const

/** A learner's progress through a topic's exercises, by their latest results. */
export interface TopicProgress {
  /** Exercises with a result. */
  answered: number
  /** Exact-graded exercises. */
  exactGraded: number
  /** Exact-graded exercises whose latest result has every item right. */
  exactRight: number
  exercises: number
}

/**
 * Whether a sentence uses only words the learner can read: every word its
 * token links point at is within their vocabulary. Unlinked tokens (names,
 * numbers, words Wörter lacks) carry no word, so they never block a
 * sentence. The grammar path counts these sentences; comprehensible input
 * (#38) can ask the same question.
 */
export function usesOnlyKnownWords(
  wordIds: readonly (WordId | null | undefined)[],
  isWithinVocabulary: (wordId: WordId) => boolean,
): boolean {
  return wordIds.every((wordId) => wordId === null || wordId === undefined || isWithinVocabulary(wordId))
}

const key = (id: TopicId) => String(id)

/** A topic's mark on the grammar path page. */
export type GrammarTopicMark = 'done' | 'not-yet' | 'ready'

/** What the grammar path knows about one learner (or visitor), loaded once. */
export class GrammarPathState {
  private readonly topics: Map<string, GrammarIndexTopic>

  private readonly results: Map<string, StoredExerciseResult>
  private readonly doneMarks: Set<string>

  constructor(
    readonly learnerState: LearnerState,
    topics: GrammarIndexTopic[],
    results: StoredExerciseResult[] = [],
    doneMarks: TopicId[] = [],
  ) {
    this.topics = new Map(topics.map((topic) => [key(topic.id), topic]))
    this.results = new Map(results.map((result) => [key(result.exerciseId), result]))
    this.doneMarks = new Set(doneMarks.map(key))
  }

  private get isVisitor(): boolean {
    return this.learnerState.learner.kind === 'visitor'
  }

  /** The learner's latest result on an exercise, or null. */
  resultOf(exerciseId: ExerciseId): StoredExerciseResult | null {
    return this.results.get(key(exerciseId)) ?? null
  }

  /** Whether the learner has marked the topic done. */
  isMarkedDone(topicId: TopicId): boolean {
    return this.doneMarks.has(key(topicId))
  }

  /**
   * A learner's progress through the topic's exercises by their latest
   * results (an exercise is right when every item is); null for a visitor,
   * whose results are not kept, or a topic the index doesn't hold.
   */
  progressOf(topicId: TopicId): TopicProgress | null {
    const topic = this.topics.get(key(topicId))
    if (!topic || this.isVisitor) return null
    const exact = topic.exercises.filter((exercise) => exercise.grading === 'exact')
    return {
      answered: topic.exercises.filter((exercise) => this.results.has(key(exercise.id))).length,
      exactGraded: exact.length,
      exactRight: exact.filter((exercise) => this.results.get(key(exercise.id))?.correct === true).length,
      exercises: topic.exercises.length,
    }
  }

  /** Whether the topic's exercises alone make it done: every one answered, at least 80% of the exact-graded right. */
  isDoneByExercises(topicId: TopicId): boolean {
    const progress = this.progressOf(topicId)
    if (!progress || progress.exercises === 0 || progress.answered < progress.exercises) return false
    return progress.exactRight * DONE_SHARE.denominator >= progress.exactGraded * DONE_SHARE.numerator
  }

  /**
   * A done topic: every exercise answered and at least 80% of the
   * exact-graded ones right, or marked done by the learner. A topic without
   * exercises is done only when marked. A visitor's topics are never done.
   */
  isDone(topicId: TopicId): boolean {
    if (this.isVisitor) return false
    return this.isMarkedDone(topicId) || this.isDoneByExercises(topicId)
  }

  /**
   * How many topics there are, how many are ready and how many are done (the
   * progress view, #40), by the same rules as each topic's mark. A done topic
   * counts as ready only if it is ready too.
   */
  topicCounts(): { done: number; ready: number; topics: number } {
    const ids = [...this.topics.values()].map((topic) => topic.id)
    return {
      done: ids.filter((id) => this.isDone(id)).length,
      ready: ids.filter((id) => this.isReady(id)).length,
      topics: ids.length,
    }
  }

  /** Whether the sentence uses only words within the learner's vocabulary. */
  readsSentence(sentence: { wordIds: readonly (WordId | null)[] }): boolean {
    return usesOnlyKnownWords(sentence.wordIds, (wordId) => this.learnerState.isWithinVocabulary(wordId))
  }

  /** A topic's mark: done (whatever its readiness), else ready, else not yet. */
  markOf(topicId: TopicId): GrammarTopicMark {
    if (this.isDone(topicId)) return 'done'
    return this.isReady(topicId) ? 'ready' : 'not-yet'
  }

  /**
   * The items (a topic's sentences or exercises) with those that use only
   * words within the vocabulary first; otherwise in the order given.
   */
  withinVocabularyFirst<T>(items: readonly T[], wordIdsOf: (item: T) => readonly (WordId | null)[]): T[] {
    const within: T[] = []
    const beyond: T[] = []
    for (const item of items) {
      ;(this.readsSentence({ wordIds: wordIdsOf(item) }) ? within : beyond).push(item)
    }
    return [...within, ...beyond]
  }

  /**
   * A ready topic: for a learner, at least 10 sentences labelled with it use
   * only words in their vocabulary; for a visitor, its first batch is at most
   * their current batch. Either way every prerequisite must be ready too, and
   * theirs in turn. A prerequisite the index doesn't hold (unpublished or
   * archived) is ignored. A topic inside a prerequisite cycle is never ready
   * (Wörter has none: every prerequisite comes earlier in its learning order).
   */
  isReady(topicId: TopicId): boolean {
    const id = key(topicId)
    const known = this.ready.get(id)
    if (known !== undefined) return known

    const topic = this.topics.get(id)
    const result = Boolean(
      topic &&
        !this.inCycle(id) &&
        topic.prerequisites
          .filter((prerequisite) => this.topics.has(key(prerequisite)))
          .every((prerequisite) => this.isReady(prerequisite)) &&
        this.ownReadiness(topic),
    )
    this.ready.set(id, result)
    return result
  }

  private readonly ready = new Map<string, boolean>()

  private ownReadiness(topic: GrammarIndexTopic): boolean {
    const learner = this.learnerState.learner
    if (learner.kind === 'visitor') {
      return topic.firstBatch !== null && topic.firstBatch <= learner.currentBatch
    }
    return topic.sentences.filter((sentence) => this.readsSentence(sentence)).length >= READY_SENTENCES
  }

  /** Whether a topic can reach itself through its prerequisites. */
  private inCycle(id: string): boolean {
    const seen = new Set<string>()
    const stack = [...(this.topics.get(id)?.prerequisites ?? []).map(key)]
    while (stack.length > 0) {
      const next = stack.pop()!
      if (next === id) return true
      if (seen.has(next)) continue
      seen.add(next)
      stack.push(...(this.topics.get(next)?.prerequisites ?? []).map(key))
    }
    return false
  }
}

/** The grammar path (spec #15): ready and done topics, exercise results, done marks. */
export class GrammarPathEngine {
  constructor(private readonly ports: { grammar: GrammarIndexPort; progress: GrammarProgressPort }) {}

  async load(state: LearnerState): Promise<GrammarPathState> {
    const learner = state.learner
    if (learner.kind === 'visitor') {
      return new GrammarPathState(state, await this.ports.grammar.findTopics())
    }
    const [topics, results, marks] = await Promise.all([
      this.ports.grammar.findTopics(),
      this.ports.progress.findResults(learner.id),
      this.ports.progress.findDoneMarks(learner.id),
    ])
    return new GrammarPathState(state, topics, results, marks)
  }

  /** Keeps a learner's attempt at an exercise: its latest result, and one more in its history. */
  async recordAttempt(learnerId: LearnerId, attempt: ExerciseAttempt, now: Date): Promise<void> {
    await this.ports.progress.saveAttempt(learnerId, attempt, now)
  }

  /** The learner's mark done / not done on a topic. */
  async setDoneMark(learnerId: LearnerId, topicId: TopicId, done: boolean): Promise<void> {
    await this.ports.progress.setDoneMark(learnerId, topicId, done)
  }
}
