import { generalTopicKeys, lidTest, lidTopicKeys } from '@/features/exam/lid'
import type { LidScore, ListedQuestion } from './types'

/**
 * The rules of the test "Leben in Deutschland" (#152), pure: which questions a test asks, and what its answers come to.
 * Randomness is a parameter.
 */

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1))
    ;[copy[index], copy[other]] = [copy[other], copy[index]]
  }
  return copy
}

/**
 * A test as the real one: 30 general questions chosen at random but spread over the topics (the topics take turns, in an
 * order drawn anew, each giving one of its questions at random until it has none left), then 3 of the learner's state.
 * A catalogue with fewer gives all it has.
 */
export function chooseTestQuestions(general: readonly ListedQuestion[], state: readonly ListedQuestion[], random: () => number): number[] {
  const piles = shuffled(generalTopicKeys, random)
    .map((topic) => shuffled(general.filter((question) => question.topic === topic), random))
    .filter((pile) => pile.length > 0)
  const chosen: number[] = []
  while (chosen.length < lidTest.generalQuestions && piles.some((pile) => pile.length > 0)) {
    for (const pile of piles) {
      const next = pile.shift()
      if (next && chosen.length < lidTest.generalQuestions) chosen.push(next.id)
    }
  }
  return [...chosen, ...shuffled(state, random).slice(0, lidTest.stateQuestions).map(({ id }) => id)]
}

/** The lines of a test with this many questions: 15 and 17 of 33, and the same share of a smaller test, rounded up. */
export function linesFor(total: number): { naturalisation: number; pass: number } {
  const full = lidTest.generalQuestions + lidTest.stateQuestions
  return { naturalisation: Math.ceil((total * lidTest.naturalisation) / full), pass: Math.ceil((total * lidTest.pass) / full) }
}

export function scoreOf(total: number, right: number): LidScore {
  const lines = linesFor(total)
  return { naturalisation: right >= lines.naturalisation, passed: right >= lines.pass, right, total }
}

/** How many new question cards a day brings: 310 questions in about a month. */
export const NEW_QUESTION_CARDS_A_DAY = 10

/**
 * The questions of today's new question cards: the questions without a card, the topics taking turns (the one with the
 * fewest cards first, then in the order of the topics, so a day is never all one topic), each topic's in the order of
 * the catalogue; as many as today still has of its ten. `dayStart` is when today began.
 */
export function newQuestions(
  questions: readonly ListedQuestion[],
  cards: readonly { createdAt: Date; question: number }[],
  dayStart: Date,
): ListedQuestion[] {
  const slots = NEW_QUESTION_CARDS_A_DAY - cards.filter(({ createdAt }) => createdAt >= dayStart).length
  const has = new Set(cards.map(({ question }) => question))
  const topics = lidTopicKeys.map((topic) => ({
    cards: questions.filter((question) => question.topic === topic && has.has(question.id)).length,
    next: questions.filter((question) => question.topic === topic && !has.has(question.id)),
  }))
  const chosen: ListedQuestion[] = []
  while (chosen.length < slots) {
    const turn = topics.reduce<(typeof topics)[number] | null>((best, topic) => (topic.next.length > 0 && (!best || topic.cards < best.cards) ? topic : best), null)
    if (!turn) break
    chosen.push(turn.next.shift()!)
    turn.cards += 1
  }
  return chosen
}
