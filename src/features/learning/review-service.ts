import { z } from 'zod'

import { MAX_ANSWER_LENGTH } from '@/features/grammar/exercises/grading'
import { hidesExample } from '@/features/learning-options/hidden-words'
import type { MemoryHookService } from '@/features/memory-hooks/service'

import { cardPairs, pairKey, utcDayStart, type CardPair, type CollocationPairsPort, type HiddenWordsPort } from './collocation-cards'
import type { CheckedForm } from './form-cards'
import type { ReviewContentPort } from './review-content'
import { chooseSentences, type SharedSentencesPort } from './shared-sentences'
import type { ReviewEngine, ReviewPreview, ReviewSession } from './review-engine'
import { reviewRatings } from './scheduler'
import type { ReviewCard } from './review-types'
import {
  toCollocationCardView,
  toMistakeCardView,
  toPhraseCardView,
  type PhraseCardContent,
  toAdjectivePatternCardView,
  toPatternCardView,
  toReviewCardView,
  usualExample,
  type ReviewCardView,
  type ReviewWordContent,
} from './review-view-model'
import type { LearnerContext, WordId } from './types'

type Learner = Extract<LearnerContext, { kind: 'learner' }>

/** What phrase and mistake cards (#147) show, read as the public would: published exam phrases and grammar topics. */
export interface ExamCardContentPort {
  findPhrases(ids: readonly number[]): Promise<PhraseCardContent[]>
  findTopics(ids: readonly number[]): Promise<{ id: number; name: string; slug: string }[]>
}

export type ReviewAnswerResult = { status: 'already-answered' | 'answered' | 'error' | 'not-found' | 'refused' }

/** A form card checked (#93): each field's verdict with the right forms, once right or recorded as again. */
export type FormCardCheckResult =
  | { forms: CheckedForm[]; status: 'right' | 'wrong' }
  | { status: 'already-answered' | 'error' | 'not-found' }

/** What was typed on a form card or pattern card: one or two fields, each as long as an exercise's blank takes. */
const typedSchema = z.array(z.string().max(MAX_ANSWER_LENGTH)).min(1).max(2)

const answerSchema = z.object({
  /** On a pattern card about an adjective's ending (#95): the adjective it asked with. */
  adjectiveId: z.union([z.number().int().positive(), z.string().min(1)]).optional(),
  cardId: z.union([z.number().int().positive(), z.string().min(1)]),
  rating: z.enum(reviewRatings),
  reps: z.number().int().min(0),
  wordId: z.union([z.number().int().positive(), z.string().min(1)]),
  /** With shared-sentence cards on (#88): the example the card showed, or null for none chosen. */
  example: z.union([z.number().int().positive(), z.string().min(1), z.null()]).optional(),
  /** On a form card (#93): what was typed, for the server to grade. */
  typed: typedSchema.optional(),
})

const checkSchema = answerSchema.pick({ adjectiveId: true, cardId: true, reps: true, wordId: true }).extend({ typed: typedSchema })

/**
 * The review screen's service: a session's cards as the screen shows them,
 * a preview before it starts, and answers. The learner comes from the
 * session, never from the screen.
 */
export class ReviewService {
  constructor(
    private readonly engine: ReviewEngine,
    private readonly content: ReviewContentPort,
    private readonly now: () => Date = () => new Date(),
    /** #88's review card options: the pairs collocation cards show. */
    private readonly options: {
      collocations?: CollocationPairsPort
      /** What phrase and mistake cards (#147) show: published exam phrases and grammar topics, by id. */
      examCards?: ExamCardContentPort
      /** For the words in collocation cards' examples (#88). */
      hiddenWords?: HiddenWordsPort
      /** The words' memory hooks and gender images, shown with the answer (#86). */
      memoryHooks?: Pick<MemoryHookService, 'forWords'>
      sentences?: SharedSentencesPort
    } = {},
  ) {}

  /**
   * What a session started now would bring. With shared-sentence cards on
   * (#88), the due cards are the ones the session would show: the same
   * choice of sentences, so a card the sibling rule leaves out today is not
   * counted. `at` asks for a session at another time, such as the end of the
   * day (#136).
   */
  async preview(learner: Learner, at: Date = this.now()): Promise<ReviewPreview> {
    if (!learner.review?.sharedSentenceCards || !this.options.sentences) return this.engine.preview(learner, at)
    const { preview, session } = await this.engine.previewSession(learner, at)
    return { ...preview, dueCards: (await this.sessionCards(learner, session)).cards.length }
  }

  /**
   * The earliest time until `until` at which a session has cards (#136); null without any until then. New cards come
   * with a UTC day, so this asks for the day of `until`.
   */
  async nextCardsAt(learner: Learner, until: Date): Promise<Date | null> {
    const { preview, session } = await this.engine.previewSession(learner, until)
    const times = (await this.countedCards(learner, session)).map(({ scheduling }) => scheduling.due.getTime())
    if (preview.newWords + (preview.newCollocationCards ?? 0) + (preview.newFormCards ?? 0) + (preview.newPhraseCards ?? 0) > 0) times.push(utcDayStart(until))
    return times.length > 0 ? new Date(Math.min(...times)) : null
  }

  /** The due cards `preview` counts. */
  private async countedCards(learner: Learner, session: ReviewSession): Promise<ReviewCard[]> {
    if (!learner.review?.sharedSentenceCards || !this.options.sentences) return session.cards
    const shown = new Set((await this.sessionCards(learner, session)).cards.map(({ id }) => id))
    return session.cards.filter(({ id }) => shown.has(id))
  }

  /**
   * Starts a session (introducing today's new words) and shows its cards. A
   * card whose word is no longer published and active is left out.
   */
  async start(learner: Learner): Promise<{ cards: ReviewCardView[] }> {
    const { cards, words } = await this.sessionCards(learner, await this.engine.start(learner, this.now()))
    return { cards: await this.withMemoryHooks(learner, cards, words) }
  }

  /**
   * The cards with their words' memory hooks and gender images (#86), read
   * together for the whole session. A collocation card has none: it asks for
   * a word pair, not for its word; nor has a pattern card (#94), whose noun
   * only serves the pattern.
   */
  private async withMemoryHooks(
    learner: Learner,
    cards: ReviewCardView[],
    words: ReadonlyMap<string, ReviewWordContent>,
  ): Promise<ReviewCardView[]> {
    if (!this.options.memoryHooks) return cards
    const ofNoWord = (card: ReviewCardView) => ['collocation', 'mistake', 'pattern', 'phrase'].includes(card.cardType)
    const asked = new Set(cards.flatMap((card) => (ofNoWord(card) ? [] : [String(card.wordId)])))
    const hooks = await this.options.memoryHooks.forWords(
      [...asked].flatMap((id) => words.get(id) ?? []),
      learner,
      { genderImages: learner.genderImages !== false },
    )
    return cards.map((card) => {
      const ofWord = ofNoWord(card) || card.cardType === 'phrase' || card.cardType === 'mistake' ? undefined : hooks.get(String(card.wordId))
      if (!ofWord) return card
      return {
        ...card,
        ...(ofWord.genderImage ? { genderImage: ofWord.genderImage } : {}),
        ...(ofWord.shown ? { memoryHook: ofWord.shown } : {}),
      }
    })
  }

  /** The cards a session shows, as the screen shows them: what both `start` and the preview count. */
  private async sessionCards(
    learner: Learner,
    session: ReviewSession,
  ): Promise<{ cards: ReviewCardView[]; words: ReadonlyMap<string, ReviewWordContent> }> {
    const wordIds = cardWordIds(session)
    const words = new Map((await this.content.findWords(wordIds, learner.options)).map((word) => [String(word.id), word]))
    const pairs = await this.pairsOf(session, wordIds)
    const chosen = await this.chooseSentences(learner, session, new Set(pairs.keys()), (card) => {
      const word = words.get(String(card.wordId))
      return word ? usualExample(word, session.knownUpToBatch) : null
    })
    const hidden = await this.hiddenExampleWords(learner, session, pairs)
    const exampleHidden = (pair: CardPair) => (pair.source.example?.words ?? []).some((key) => hidden.has(key))
    const { phrases, topics } = await this.examCardContent(session)
    const cards = session.cards.flatMap((card): ReviewCardView[] => {
        // A phrase card (#147) shows while its phrase is published; a mistake card always, its topic while that is.
        if (card.cardType === 'phrase') {
          const phrase = phrases.get(String(card.wordId))
          return phrase ? [toPhraseCardView(card, phrase)] : []
        }
        if (card.cardType === 'mistake') {
          const topic = card.mistake?.topic == null ? undefined : topics.get(String(card.mistake.topic))
          return [toMistakeCardView(card, topic ? { name: topic.name, slug: topic.slug } : null)]
        }
        if (card.cardType === 'pattern') {
          // A pattern card (#94) shows with the words this session chose for it, while they are published and active.
          const asked = session.patterns?.get(card.id)
          const noun = asked && words.get(String(asked.wordId))
          if (!noun) return []
          if (asked.adjectiveId === undefined) return [toPatternCardView(card, noun, asked.question)]
          const adjective = words.get(String(asked.adjectiveId))
          return adjective ? [toAdjectivePatternCardView(card, noun, adjective, asked.question)] : []
        }
        const word = words.get(String(card.wordId))
        if (!word) return []
        const sentence = chosen?.get(card.id)
        if (sentence === 'left-out') return []
        if (card.cardType !== 'collocation') return [toReviewCardView(card, word, session.knownUpToBatch, sentence)]
        // A collocation card shows while both words are published and active and #25 still pairs them.
        const partner = words.get(String(card.partnerId))
        const pair = pairs.get(pairKey(card.wordId, card.partnerId ?? ''))
        return partner && pair ? [toCollocationCardView(card, word, partner, pair, exampleHidden(pair))] : []
      })
    return { cards, words }
  }

  /** The exam phrases and grammar topics a session's phrase and mistake cards (#147) show, by id, read once. */
  private async examCardContent(session: ReviewSession) {
    const ids = (type: 'mistake' | 'phrase') =>
      [...new Set(session.cards.flatMap((card) => (card.cardType !== type ? [] : type === 'phrase' ? [Number(card.wordId)] : card.mistake?.topic == null ? [] : [card.mistake.topic])))]
    const [phraseIds, topicIds] = [ids('phrase'), ids('mistake')]
    const port = this.options.examCards
    const [phrases, topics] = await Promise.all([
      port && phraseIds.length > 0 ? port.findPhrases(phraseIds) : [],
      port && topicIds.length > 0 ? port.findTopics(topicIds) : [],
    ])
    return {
      phrases: new Map(phrases.map((phrase) => [String(phrase.id), phrase])),
      topics: new Map(topics.map((topic) => [String(topic.id), topic])),
    }
  }

  /**
   * With "hide vulgar and offensive words" on: the hidden words among the
   * list words of the session's collocation cards' examples, read once, so
   * an example holding one is hidden as on the word page (#25, #88).
   */
  private async hiddenExampleWords(learner: Learner, session: ReviewSession, pairs: ReadonlyMap<string, CardPair>) {
    if (!learner.options.hideVulgarAndOffensiveWords || !this.options.hiddenWords) return new Set<string>()
    const keys = session.cards.flatMap((card) =>
      card.cardType === 'collocation' ? (pairs.get(pairKey(card.wordId, card.partnerId ?? ''))?.source.example?.words ?? []) : [],
    )
    if (keys.length === 0) return new Set<string>()
    return new Set(await this.options.hiddenWords.findHiddenImportKeys([...new Set(keys)]))
  }

  /**
   * #25's pairs a session needs, by pair key: its collocation cards', and
   * with shared-sentence cards on those of the words being learnt (#88).
   */
  private async pairsOf(session: ReviewSession, wordIds: readonly WordId[]) {
    const sentences = session.sentences && this.options.sentences
    const pairIds = sentences ? [...new Set([...wordIds.map(Number), ...session.sentences!.learning])] : wordIds
    const needed = sentences || session.cards.some((card) => card.cardType === 'collocation')
    return new Map(
      (needed && this.options.collocations ? cardPairs(await this.options.collocations.findPairs(pairIds)) : []).map(
        (pair) => [pairKey(pair.wordId, pair.partnerId), pair],
      ),
    )
  }

  /**
   * With shared-sentence cards on (#88): the sentence each meaning card
   * shows, read in one query for the whole session, or the sibling rule
   * leaving it out. Undefined with the option off.
   */
  private async chooseSentences(
    learner: Learner,
    session: ReviewSession,
    linkedPairs: ReadonlySet<string>,
    usualOf: (card: ReviewCard) => { germanSentence: string } | null,
  ) {
    if (!session.sentences || !this.options.sentences) return undefined
    const meaningCards = session.cards.filter((card) => card.cardType === 'meaning')
    const cardWordIds = [...new Map(meaningCards.map((card) => [String(card.wordId), card.wordId])).values()]
    // The examples shown today and each card's last, for their text: a sentence is its text.
    const shownIds = [
      ...new Set([
        ...session.sentences.shownToday.map((entry) => entry.example),
        ...meaningCards.flatMap((card) => (card.lastExample == null ? [] : [card.lastExample])),
      ]),
    ]
    const { sentences, shown, words } =
      cardWordIds.length > 0
        ? await this.options.sentences.findSentences({
            cardWordIds,
            hideVulgarAndOffensiveWords: learner.options.hideVulgarAndOffensiveWords,
            learning: session.sentences.learning,
            linkedPairs,
            shownIds,
            vocabulary: session.sentences.vocabulary,
          })
        : { sentences: [], shown: [], words: [] }
    // A sentence with a word the learner hides is not shown, as with the usual examples.
    const wordsById = new Map(words.map((word) => [Number(word.id), word]))
    const visible = sentences.filter(
      (sentence) =>
        !hidesExample(
          sentence.tokenLinks.flatMap((token) => wordsById.get(Number(token.word)) ?? []),
          learner.options,
        ),
    )
    return chooseSentences(meaningCards, visible, words, session.sentences, linkedPairs, shown, usualOf)
  }

  async answer(learner: Learner, input: unknown): Promise<ReviewAnswerResult> {
    const parsed = answerSchema.safeParse(input)
    if (!parsed.success) return { status: 'error' }
    // The example names the sentence shown only with shared-sentence cards on.
    const { example, ...answer } = parsed.data
    const shown = learner.review?.sharedSentenceCards && example !== undefined ? { example } : {}

    const outcome = await this.engine.answer(learner, { ...answer, ...shown }, this.now())
    return { status: outcome.status }
  }

  /** Checks a form card's typed forms (#93): a wrong answer is recorded as again, a right one waits for its rating. */
  async check(learner: Learner, input: unknown): Promise<FormCardCheckResult> {
    const parsed = checkSchema.safeParse(input)
    if (!parsed.success) return { status: 'error' }

    const outcome = await this.engine.check(learner, parsed.data, this.now())
    return outcome.status === 'refused' ? { status: 'error' } : outcome
  }
}

/** The words a session's cards are on, collocation cards' partners and pattern cards' nouns and adjectives too, each once. */
function cardWordIds(session: ReviewSession): WordId[] {
  const ids = session.cards.flatMap((card) => {
    // Phrase and mistake cards (#147) are about no word.
    if (card.cardType === 'phrase' || card.cardType === 'mistake') return []
    if (card.cardType === 'pattern') {
      const asked = session.patterns?.get(card.id)
      return asked ? [asked.wordId, asked.adjectiveId ?? []].flat() : []
    }
    return card.cardType === 'collocation' && card.partnerId != null ? [card.wordId, card.partnerId] : [card.wordId]
  })
  return [...new Map(ids.map((id) => [String(id), id])).values()]
}
