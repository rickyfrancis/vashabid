import type { LearnerState } from './engine'
import type {
  GrammarIndexPort,
  GrammarIndexTopic,
  GrammarProgressPort,
  IndexSentence,
  TopicId,
} from './grammar-path-types'
import type { WordId } from './types'

/** How many sentences labelled with a topic a learner must be able to read for it to be ready (spec #15). */
export const READY_SENTENCES = 10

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

/** What the grammar path knows about one learner (or visitor), loaded once. */
export class GrammarPathState {
  private readonly topics: Map<string, GrammarIndexTopic>

  constructor(
    readonly learnerState: LearnerState,
    topics: GrammarIndexTopic[],
  ) {
    this.topics = new Map(topics.map((topic) => [key(topic.id), topic]))
  }

  /** Whether the sentence uses only words within the learner's vocabulary. */
  readsSentence(sentence: Pick<IndexSentence, 'wordIds'>): boolean {
    return usesOnlyKnownWords(sentence.wordIds, (wordId) => this.learnerState.isWithinVocabulary(wordId))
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
    const topics = await this.ports.grammar.findTopics()
    return new GrammarPathState(state, topics)
  }
}
