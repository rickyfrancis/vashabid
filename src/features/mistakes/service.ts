import type { GrammarMistake, LearnerError } from '@payload-types'

import { cefrLevels, type CefrLevel } from '@/lib/content/cefr'
import { cleanText } from '@/lib/content'
import { SentenceWordRepository } from '@/features/words/sentence-word-repository'
import { markedSentence } from './marked-sentence'
import { MistakeRepository, type MistakeRepositoryPort } from './repository'
import type {
  ConfusableGroupViewModel,
  MistakeViewModel,
  TopicLearnerErrorExampleViewModel,
  TopicTrapsViewModel,
  WordConfusablesViewModel,
} from './types'

type Relationship = null | number | undefined | { id: number }

function relationshipID(value: Relationship): null | number {
  if (value === null || value === undefined) return null
  return typeof value === 'number' ? value : value.id
}

function toMistake(mistake: GrammarMistake): MistakeViewModel | null {
  const wrong = cleanText(mistake.wrong)
  if (!wrong) return null
  return {
    correct: cleanText(mistake.correct),
    correction: cleanText(mistake.correction),
    englishMessage: cleanText(mistake.englishMessage),
    id: mistake.id,
    wrong: markedSentence(wrong),
  }
}

function toMistakes(mistakes: GrammarMistake[]): MistakeViewModel[] {
  return mistakes.map(toMistake).filter((mistake) => mistake !== null)
}

function wordsOf(mistake: GrammarMistake): number[] {
  const ids = [...(mistake.words?.right ?? []), ...(mistake.words?.confused ?? [])].map((word) =>
    relationshipID(word as Relationship),
  )
  return [...new Set(ids.filter((id) => id !== null))]
}

/** A topic's learner sentences by CEFR level, each with its error type's rate at that level. */
function topicLearnerErrors(errors: LearnerError[], topicID: number): TopicTrapsViewModel['learnerErrors'] {
  const byLevel = new Map<CefrLevel, TopicLearnerErrorExampleViewModel[]>()
  for (const error of errors) {
    const errorType = cleanText(error.description) ?? error.errorType
    for (const example of error.examples ?? []) {
      if (relationshipID(example.topic as Relationship) !== topicID) continue
      const learner = cleanText(example.learnerSentence)
      const corrected = cleanText(example.correctedSentence)
      if (!learner || !corrected) continue
      const level = example.level as CefrLevel
      const rate = (error.levels ?? []).find((entry) => entry.level === level)?.per100Words
      byLevel.set(level, [
        ...(byLevel.get(level) ?? []),
        { corrected, errorType, learner: markedSentence(learner), per100Words: rate ?? null },
      ])
    }
  }
  return cefrLevels.flatMap((level) => {
    const examples = byLevel.get(level)
    return examples ? [{ examples, level }] : []
  })
}

export class MistakeService {
  constructor(
    private readonly repository: MistakeRepositoryPort = new MistakeRepository(),
    private readonly words: Pick<SentenceWordRepository, 'findByIDs'> = new SentenceWordRepository(),
  ) {}

  /** A grammar topic page's common mistakes and real learner errors (#33); null for an unknown topic. */
  async getTopicTraps(slug: string): Promise<TopicTrapsViewModel | null> {
    const topicID = await this.repository.findTopicBySlug(slug)
    if (topicID === null) return null
    const [mistakes, learnerErrors] = await Promise.all([
      this.repository.findTopicMistakes(topicID),
      this.repository.findTopicLearnerErrors(topicID),
    ])
    return { learnerErrors: topicLearnerErrors(learnerErrors, topicID), mistakes: toMistakes(mistakes) }
  }

  /**
   * A word page's confusable words (#33): every mistake in which the word is
   * a right or confused word, learner-relevant or not (they are about this
   * word), grouped by the other words, linked to their pages. Null for an
   * unknown word.
   */
  async getWordConfusables(slug: string): Promise<WordConfusablesViewModel | null> {
    const word = await this.repository.findWordBySlug(slug)
    if (!word) return null
    const mistakes = await this.repository.findWordMistakes(word.id)
    const otherIDs = [...new Set(mistakes.flatMap(wordsOf))].filter((id) => id !== word.id)
    const linked = new Map(
      (await this.words.findByIDs(otherIDs))
        .filter((other) => other.linkable)
        .map((other) => [other.id, { headword: other.headword.trim(), slug: other.slug }]),
    )

    const groups = new Map<string, ConfusableGroupViewModel>()
    for (const mistake of mistakes) {
      const view = toMistake(mistake)
      if (!view) continue
      const others = wordsOf(mistake).flatMap((id) => {
        const other = linked.get(id)
        return other ? [other] : []
      })
      const key = others.map((other) => other.slug).join(' ')
      const group = groups.get(key) ?? { mistakes: [], words: others }
      group.mistakes.push(view)
      groups.set(key, group)
    }

    return {
      groups: [...groups.values()].toSorted((a, b) => Number(a.words.length === 0) - Number(b.words.length === 0)),
      headword: word.headword.trim(),
    }
  }
}
