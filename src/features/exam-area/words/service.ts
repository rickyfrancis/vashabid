import { z } from 'zod'

import { examTopicKeys } from '@/features/exam/parts'
import type { LearnerState, LearningEngine } from '@/features/learning/engine'
import type { IndexWord, LearnerId } from '@/features/learning/types'
import { shuffled, type PlacementQuestion } from '@/features/placement-test/placement-question'
import { questionNear } from '@/features/placement-test/service'
import type { PlacementWordsPort } from '@/features/placement-test/types'
import type {
  ExamWordsOverview,
  ExamWordsPort,
  ListWord,
  QuickCheckGroup,
  QuickCheckOutcome,
  TopicKey,
  TopicProgress,
  TopicWord,
  WordStage,
} from './types'

/** How many list words the quick check shows at once. */
export const QUICK_CHECK_GROUP = 20

/** How many ticked words are asked after each group. */
export const QUICK_CHECK_QUESTIONS = 2

/** A meaning question of the quick check has the right meaning and two wrong ones. */
const WRONG_OPTIONS = 2

/** The longest option is far shorter. */
const MAX_CHOICE_LENGTH = 300

/** Postgres' largest integer: a longer number is no word's id. */
const MAX_WORD_ID = 2_147_483_647

const wordId = z.number().int().positive().max(MAX_WORD_ID)
const unique = (ids: number[]) => new Set(ids).size === ids.length

const finishSchema = z
  .object({
    answers: z
      .array(z.object({ choice: z.string().max(MAX_CHOICE_LENGTH).nullable(), wordId }))
      .max(QUICK_CHECK_QUESTIONS)
      .refine((answers) => unique(answers.map(({ wordId }) => wordId))),
    ticked: z.array(wordId).max(QUICK_CHECK_GROUP).refine(unique),
  })
  .refine(({ answers, ticked }) => answers.every((answer) => ticked.includes(answer.wordId)))

/** Where a quick check group comes from: one exam topic, the words without one, or the start of the exam path. */
export type GroupSource = TopicKey | 'path'

const topicsOf = ({ topics }: ListWord): TopicKey[] => (topics.length > 0 ? topics : ['other'])

/**
 * The Words page of the exam area (#145): the exam topics with what is learnt, each topic's words, and the quick
 * check. It reads the learner through the learning engine's state, and marks words known through the engine, as a
 * word page does. With no list imported there is nothing (null).
 */
export class ExamWordsService {
  private readonly random: () => number

  constructor(
    private readonly ports: {
      list: ExamWordsPort
      placement: Pick<PlacementWordsPort, 'findByIds' | 'findNear'>
      random?: () => number
    },
  ) {
    this.random = ports.random ?? Math.random
  }

  /** The list words this learner sees, in path order, with their topics: hidden words left out when they hide them. */
  private async listed(state: LearnerState): Promise<null | { topics: Map<number, TopicKey[]>; words: IndexWord[] }> {
    const list = await this.ports.list.findListWords()
    if (list.length === 0) return null
    const topics = new Map(list.map((word) => [word.wordId, topicsOf(word)]))
    const words = state.inPathOrder(list.map(({ wordId }) => wordId)).filter(({ id }) => !state.hidesWord(id))
    return { topics, words }
  }

  async overview(state: LearnerState): Promise<ExamWordsOverview | null> {
    const listed = await this.listed(state)
    if (!listed) return null
    const progress = (topic: TopicKey | null): TopicProgress => {
      const words = topic === null ? listed.words : listed.words.filter(({ id }) => listed.topics.get(Number(id))?.includes(topic))
      const stages = words.map(({ id }) => stageOf(state, id))
      return {
        known: stages.filter((stage) => stage === 'known').length,
        learnt: stages.filter((stage) => stage === 'known' || stage === 'learnt').length,
        topic: topic ?? 'other',
        total: words.length,
      }
    }
    const { known, learnt, total } = progress(null)
    const topics = [...examTopicKeys, 'other' as const].map(progress).filter((topic) => topic.total > 0)
    return { known, learnt, topics, total }
  }

  /** A topic's words, most frequent first, with their meaning and learning stage. */
  async topic(state: LearnerState, topic: TopicKey): Promise<null | TopicWord[]> {
    const listed = await this.listed(state)
    if (!listed) return null
    const words = listed.words.filter(({ id }) => listed.topics.get(Number(id))?.includes(topic))
    const cards = await this.ports.list.findWordCards(words.map(({ id }) => Number(id)))
    return cards.map((card) => ({ ...card, stage: stageOf(state, card.id) }))
  }

  /**
   * The next group of the quick check: up to 20 list words after the place `after` in the exam path, from one topic or
   * the whole path, that are neither known nor learnt. `next` is where the group after it starts, null after the last.
   */
  async group(state: LearnerState, { after, from }: { after: number; from: GroupSource }): Promise<null | QuickCheckGroup> {
    const listed = await this.listed(state)
    if (!listed) return null
    const open = listed.words
      .map((word, place) => ({ place, word }))
      .filter(({ place, word }) => {
        if (place <= after) return false
        if (from !== 'path' && !listed.topics.get(Number(word.id))?.includes(from)) return false
        const stage = stageOf(state, word.id)
        return stage === 'new' || stage === 'learning'
      })
    const group = open.slice(0, QUICK_CHECK_GROUP)
    const cards = await this.ports.list.findWordCards(group.map(({ word }) => Number(word.id)))
    return {
      next: open.length > group.length ? group[group.length - 1].place : null,
      words: cards.map(({ headword, id }) => ({ headword, id })),
    }
  }

  /** Two of the ticked list words, chosen at random, as meaning questions with three options; fewer where they can't be asked. */
  async questions(ticked: readonly number[]): Promise<PlacementQuestion[]> {
    const listed = new Set((await this.ports.list.findListWords()).map(({ wordId }) => wordId))
    const askable = await this.ports.placement.findByIds(ticked.filter((id) => listed.has(id)).slice(0, QUICK_CHECK_GROUP))
    const questions: PlacementQuestion[] = []
    for (const word of shuffled(askable, this.random)) {
      if (questions.length === QUICK_CHECK_QUESTIONS) break
      for (const sameType of [true, false]) {
        const question = await questionNear(this.ports.placement, word, { sameType, wrongOptions: WRONG_OPTIONS }, this.random)
        if (question) {
          questions.push(question)
          break
        }
      }
    }
    return questions
  }

  /**
   * Ends a group: a ticked word whose question was answered wrong loses its tick, and every word still ticked becomes a
   * known word through the learning engine. The browser sends the ticks and the answers; the server checks them, and
   * stores nothing but the known words.
   */
  async finish(
    learning: Pick<LearningEngine, 'addWord'>,
    learnerId: LearnerId,
    input: unknown,
    now: Date,
  ): Promise<'invalid' | QuickCheckOutcome> {
    const parsed = finishSchema.safeParse(input)
    if (!parsed.success) return 'invalid'
    const { answers, ticked } = parsed.data
    const listed = new Set((await this.ports.list.findListWords()).map(({ wordId }) => wordId))
    if (!ticked.every((id) => listed.has(id))) return 'invalid'

    const asked = new Map((await this.ports.placement.findByIds(answers.map(({ wordId }) => wordId))).map((word) => [word.id, word]))
    const wrong = new Set(
      answers
        .filter(({ choice, wordId }) => choice === null || !asked.get(wordId)?.meanings.includes(choice))
        .map(({ wordId }) => wordId),
    )
    const kept = ticked.filter((id) => !wrong.has(id))
    for (const id of kept) await learning.addWord(learnerId, id, { known: true }, now)
    const takenBack = await this.ports.list.findWordCards([...wrong])
    return { known: kept.length, takenBack: takenBack.map(({ headword, id }) => ({ headword, id })) }
  }
}

/** Where a list word stands for this learner; a retired entry counts as new. */
function stageOf(state: LearnerState, wordId: IndexWord['id']): WordStage {
  const entry = state.isWithinVocabulary(wordId) ? state.entryOf(wordId) : null
  if (!entry) return 'new'
  if (entry.known) return 'known'
  return entry.stage
}
