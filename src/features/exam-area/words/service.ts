import { z } from 'zod'

import { examTopicKeys } from '@/features/exam/parts'
import type { LearnerState, LearningEngine } from '@/features/learning/engine'
import type { IndexWord, LearnerId } from '@/features/learning/types'
import { shuffled, type PlacementWord } from '@/features/placement-test/placement-question'
import { choiceNear } from '@/features/placement-test/service'
import type { PlacementWordsPort } from '@/features/placement-test/types'
import { QUICK_CHECK_TOKEN_LIFE, readQuickCheck, seededRandom, signQuickCheck } from './quick-check-token'
import type {
  ExamWordsOverview,
  ExamWordsPort,
  ListWord,
  PathPlace,
  QuickCheckGroup,
  QuickCheckOutcome,
  QuickCheckQuestion,
  QuickCheckQuestions,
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
const ascending = (ids: readonly number[]) => [...ids].sort((one, other) => one - other)
const sameIds = (one: readonly number[], other: readonly number[]) =>
  one.length === other.length && ascending(one).every((id, index) => id === ascending(other)[index])

const tickedSchema = z.array(wordId).max(QUICK_CHECK_GROUP).refine(unique)

const finishSchema = z.object({
  answers: z
    .array(z.object({ choice: z.string().max(MAX_CHOICE_LENGTH).nullable(), wordId }))
    .max(QUICK_CHECK_QUESTIONS)
    .refine((answers) => unique(answers.map(({ wordId }) => wordId))),
  ticked: tickedSchema,
  token: z.string(),
})

/** A word the quick check can show: on the list, seen by the learner, and neither known nor learnt. */
const isOpen = (stage: WordStage) => stage === 'new' || stage === 'learning'

/** Where a quick check group comes from: one exam topic, the words without one, or the start of the exam path. */
export type GroupSource = TopicKey | 'path'

const topicsOf = ({ topics }: ListWord): TopicKey[] => (topics.length > 0 ? topics : ['other'])

/**
 * The Words page of the exam area (#145): the exam topics with what is learnt, each topic's words, and the quick
 * check. It reads the learner through the learning engine's state, and marks words known through the engine, as a
 * word page does. With no list imported there is nothing (null).
 */
export class ExamWordsService {
  constructor(
    private readonly ports: {
      list: ExamWordsPort
      placement: Pick<PlacementWordsPort, 'findByIds' | 'findNear'>
      /** The site's secret: it signs what the quick check asked, and picks the questions. */
      secret: string
    },
  ) {}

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
   * The next group of the quick check: up to 20 list words after the place `after` in the exam path (null: from its
   * start), from one topic or the whole path, that are neither known nor learnt. The place is a word's rank and id, not
   * a count: a word hidden, retired or published between two groups skips nothing and repeats nothing.
   */
  async group(state: LearnerState, { after, from }: { after: null | PathPlace; from: GroupSource }): Promise<null | QuickCheckGroup> {
    const listed = await this.listed(state)
    if (!listed) return null
    const open = listed.words.filter((word) => {
      if (after && !isAfter(word, after)) return false
      if (from !== 'path' && !listed.topics.get(Number(word.id))?.includes(from)) return false
      return isOpen(stageOf(state, word.id))
    })
    const group = open.slice(0, QUICK_CHECK_GROUP)
    const last = group.at(-1)
    const cards = await this.ports.list.findWordCards(group.map(({ id }) => Number(id)))
    return {
      next: last && open.length > group.length ? { id: Number(last.id), rank: last.rank } : null,
      words: cards.map(({ headword, id }) => ({ headword, id })),
    }
  }

  /**
   * Two of the ticked words, as meaning questions with three options; fewer where they can't be asked. The ticks must
   * be words a group could have shown: list words the learner sees, neither known nor learnt, at most 20. The same
   * ticks bring the same questions. The token says what was asked, for whom and until when.
   */
  async questions(
    state: LearnerState,
    learnerId: LearnerId,
    input: unknown,
    { language, now }: { language: 'bn' | 'en'; now: Date },
  ): Promise<'invalid' | QuickCheckQuestions> {
    const parsed = tickedSchema.safeParse(input)
    if (!parsed.success) return 'invalid'
    const ticked = ascending(parsed.data)
    const listed = await this.listed(state)
    if (!listed) return 'invalid'
    const open = new Set(listed.words.filter(({ id }) => isOpen(stageOf(state, id))).map(({ id }) => Number(id)))
    if (!ticked.every((id) => open.has(id))) return 'invalid'

    const order = seededRandom(this.ports.secret, 'order', learnerId, ticked)
    const options = seededRandom(this.ports.secret, 'options', learnerId, ticked)
    const askable = (await this.ports.placement.findByIds(ticked)).sort((one, other) => one.id - other.id)
    const questions: QuickCheckQuestion[] = []
    for (const word of shuffled(askable, order)) {
      if (questions.length === QUICK_CHECK_QUESTIONS) break
      for (const sameType of [true, false]) {
        const chosen = await choiceNear(this.ports.placement, word, { sameType, wrongOptions: WRONG_OPTIONS }, options)
        if (chosen) {
          questions.push(await this.question(word.headword, word.id, chosen, language))
          break
        }
      }
    }
    const claim = { asked: questions.map(({ wordId }) => wordId), expires: now.getTime() + QUICK_CHECK_TOKEN_LIFE, learner: String(learnerId), ticked }
    return { questions, token: signQuickCheck(claim, this.ports.secret) }
  }

  /**
   * A question with the meanings of the words chosen as its options: in Bangla only where every one of them has a
   * reviewed Bangla meaning, all different. A lone English option among Bangla ones would give the answer away.
   */
  private async question(
    headword: string,
    wordId: number,
    chosen: readonly PlacementWord[],
    language: 'bn' | 'en',
  ): Promise<QuickCheckQuestion> {
    const english: QuickCheckQuestion = { headword, language: 'en', options: chosen.map(({ meanings }) => meanings[0]), wordId }
    if (language !== 'bn') return english
    const bangla = (await this.ports.list.findWordCards(chosen.map(({ id }) => id))).map((card) => card.bangla)
    const complete = bangla.length === chosen.length && bangla.every((meaning): meaning is string => meaning !== null)
    return complete && new Set(bangla).size === bangla.length ? { ...english, language: 'bn', options: bangla } : english
  }

  /**
   * Ends a group: it takes exactly the ticks the questions were asked for, with one answer to each question, under the
   * token of those questions. A wrong answer takes its word's tick back; every word still ticked becomes a known word
   * through the learning engine. Anything else changes nothing. Sent twice, it adds nothing twice.
   */
  async finish(
    learning: Pick<LearningEngine, 'addWord'>,
    learnerId: LearnerId,
    input: unknown,
    now: Date,
  ): Promise<'invalid' | QuickCheckOutcome> {
    const parsed = finishSchema.safeParse(input)
    if (!parsed.success) return 'invalid'
    const { answers, ticked, token } = parsed.data
    const claim = readQuickCheck(token, this.ports.secret, learnerId, now)
    if (!claim || !sameIds(ticked, claim.ticked)) return 'invalid'
    if (!sameIds(answers.map(({ wordId }) => wordId), claim.asked)) return 'invalid'

    // The right answer is an English meaning of the word or, where the options were in Bangla, its Bangla one.
    const right = new Map((await this.ports.placement.findByIds(claim.asked)).map((word) => [word.id, [...word.meanings]]))
    for (const { bangla, id } of await this.ports.list.findWordCards(claim.asked)) if (bangla) right.get(id)?.push(bangla)
    const wrong = new Set(
      answers.filter(({ choice, wordId }) => choice === null || !right.get(wordId)?.includes(choice)).map(({ wordId }) => wordId),
    )
    const kept = claim.ticked.filter((id) => !wrong.has(id))
    for (const id of kept) await learning.addWord(learnerId, id, { known: true }, now)
    const takenBack = await this.ports.list.findWordCards([...wrong])
    return { known: kept.length, takenBack: takenBack.map(({ headword, id }) => ({ headword, id })) }
  }
}

/** Whether a word comes after this place in the exam path: by rank, unranked words last, then by id. */
function isAfter(word: IndexWord, place: PathPlace): boolean {
  const rank = word.rank ?? Number.POSITIVE_INFINITY
  const placeRank = place.rank ?? Number.POSITIVE_INFINITY
  return rank > placeRank || (rank === placeRank && Number(word.id) > place.id)
}

/** Where a list word stands for this learner; a retired entry counts as new. */
function stageOf(state: LearnerState, wordId: IndexWord['id']): WordStage {
  const entry = state.isWithinVocabulary(wordId) ? state.entryOf(wordId) : null
  if (!entry) return 'new'
  if (entry.known) return 'known'
  return entry.stage
}
