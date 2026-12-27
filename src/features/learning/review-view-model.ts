import type { ExamPhrasePurpose, ExamPhraseRegister } from '@/features/exam/phrases'
import type { GenderImageView, MemoryHookView } from '@/features/memory-hooks/types'
import type { GrammaticalCase } from '@/features/words/forms'
import type { SentenceSegment } from '@/features/words/sentence-links-view-model'
import type { CardPair } from './collocation-cards'
import { meaningCardExample, type CandidateExample } from './meaning-card-example'
import type { AdjectiveQuestion } from './adjective-patterns'
import type { PatternQuestion } from './patterns'
import { nounPartsAsked } from './review-cards'
import type { ExampleId, ReviewCard, ReviewCardId } from './review-types'
import type { WordId } from './types'

/** What the review screen reads of a card's word (published, as the public sees it). */
export interface ReviewWordContent {
  /** The word's English meanings where it has no Wörter meanings (a word made by hand). */
  englishMeanings: string[]
  examples: ReviewExample[]
  gender: 'das' | 'der' | 'die' | null
  headword: string
  id: WordId
  lemma: string
  meanings: { englishGloss: null | string; englishTerms: string[]; meaningId: null | string }[]
  plural: null | string
  pluralOnly: boolean
  singularOnly: boolean
  slug: string
  verb: {
    /** The perfect's auxiliaries, the usual one first. */
    auxiliaries: string[]
    partizip2: null | string
    praeteritum: null | string
    present3sg: null | string
  } | null
  wordType: string
}

/** A card's candidate example, with its words resolved to links (#24). */
export type ReviewExample = CandidateExample & {
  /** The example's id: an answer names the usual example it showed (#88, with shared-sentence cards on). */
  id?: ExampleId
  /** The sentence with each linked word as a link to its word page; the card's own word marked. */
  segments: SentenceSegment[]
}

interface CardBase {
  /** The noun's gender image (#86), part of the answer; absent for none. */
  genderImage?: GenderImageView
  id: ReviewCardId
  /** The word's memory hook (#86), part of the answer; absent for none. */
  memoryHook?: MemoryHookView
  /** The card's reviews when shown: the answer names it, so a second submit is not logged twice. */
  reps: number
  /** The word page's slug. */
  slug: string
  /** The word the card is shown for: the answer names it, so a card moved since (#41) is not answered. */
  wordId: WordId
}

/** A meaning card: German → English, with an example. */
export interface MeaningCardView extends CardBase {
  cardType: 'meaning'
  example: { banglaTranslation?: string; english: null | string; german: string; segments: SentenceSegment[] } | null
  /**
   * With shared-sentence cards on (#88): the example shown, its id for the
   * answer (sentence rotation), or null for the usual example.
   */
  exampleId?: ExampleId | null
  headword: string
  meanings: string[]
}

/** A noun's gender and plural; a part the noun lacks is null and not asked. */
export interface GenderAndPluralCardView extends CardBase {
  cardType: 'gender-and-plural'
  /** The noun with its article (der Mann). */
  gender: null | string
  lemma: string
  /** The plural with its article (die Männer). */
  plural: null | string
}

/** A verb's principal parts. */
export interface PrincipalPartsCardView extends CardBase {
  cardType: 'principal-parts'
  infinitive: string
  /** The Partizip II with the perfect's auxiliary (ist gegangen). */
  partizip2: string
  praeteritum: string
  present3sg: null | string
}

/**
 * A collocation card (#88): a word pair with one word gapped (Angst ___), the
 * gapped word to recall (vor) with its case, and the pair's example.
 */
export interface CollocationCardView extends CardBase {
  answer: string
  cardType: 'collocation'
  example: { english: null | string; german: string } | null
  /** The preposition's case, when the gapped word is a preposition that takes one. */
  grammaticalCase: GrammaticalCase | null
  /** The pair with the gap: the pattern text #25 imports where there is one. */
  prompt: string
}

/**
 * A form card (#93): a verb whose du and er/sie/es form the learner types.
 * The right forms are not in it: they come with the checked answer.
 */
export interface PresentFormsCardView extends CardBase {
  cardType: 'present-forms'
  infinitive: string
  meanings: string[]
}

/**
 * A pattern card (#94): a noun after a preposition, whose article and form the
 * learner types (mit ___ (die Frau)). The right answer is not in it: it comes
 * with the checked answer. The English and the word page are its noun's.
 */
export interface ArticlePatternCardView extends CardBase {
  adjective?: undefined
  cardType: 'pattern'
  meanings: string[]
  question: PatternQuestion
}

/**
 * A pattern card about an adjective's ending (#95): mit einer ___ Frau (gut).
 * The noun's gender and both words' English come with the checked answer.
 */
export interface AdjectivePatternCardView extends CardBase {
  /** The adjective it asks with: the answer names it, beside the noun. */
  adjective: { headword: string; id: WordId; meanings: string[]; slug: string }
  cardType: 'pattern'
  meanings: string[]
  /** The noun with its article. */
  noun: string
  question: AdjectiveQuestion
}

export type PatternCardView = AdjectivePatternCardView | ArticlePatternCardView

/** A phrase card (#147): purpose, register and English, then the German phrase and its example. */
export interface PhraseCardView extends Omit<CardBase, 'slug'> {
  cardType: 'phrase'
  english: string
  example: string
  german: string
  purpose: ExamPhrasePurpose
  register: ExamPhraseRegister
  /** The exam phrase. */
  wordId: WordId
}

/** A mistake card (#147): the learner's own passage, then the better version, why and the grammar topic. */
export interface MistakeCardView extends Omit<CardBase, 'slug'> {
  better: string
  cardType: 'mistake'
  passage: string
  topic: { name: string; slug: string } | null
  why: { english: string; german: string }
  /** The card itself. */
  wordId: WordId
}

/** What a phrase card shows of its exam phrase (#147). */
export type PhraseCardContent = Omit<PhraseCardView, 'cardType' | 'id' | 'reps' | 'wordId'> & { id: number }

export function toPhraseCardView(card: ReviewCard, { id, ...phrase }: PhraseCardContent): PhraseCardView {
  return { ...phrase, cardType: 'phrase', id: card.id, reps: card.scheduling.reps, wordId: id }
}

export function toMistakeCardView(card: ReviewCard, topic: MistakeCardView['topic']): MistakeCardView {
  const { better, passage, why } = card.mistake!
  return { better, cardType: 'mistake', id: card.id, passage, reps: card.scheduling.reps, topic, why, wordId: card.wordId }
}

export type ReviewCardView =
  | MistakeCardView
  | PhraseCardView
  | CollocationCardView
  | GenderAndPluralCardView
  | MeaningCardView
  | PatternCardView
  | PresentFormsCardView
  | PrincipalPartsCardView

/** The gap a collocation card shows. */
export const GAP = '___'

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * The pair with its gapped word replaced by the gap: in the pattern text #25
 * imports (a collocation's phrase, a fixed preposition's display without its
 * case), where the gapped word is in it; else the other word, then the gap (a
 * gapped adjective comes first: ___ Angst).
 */
function collocationPrompt(pattern: null | string, gapped: ReviewWordContent, other: ReviewWordContent): string {
  const text = pattern?.replace(/\s*\+\s*(Nom|Akk|Dat|Gen)\.?\s*$/, '').trim()
  if (text) {
    const at = new RegExp(`(^|[\\s(])${escapeRegExp(gapped.lemma)}(?=$|[\\s,.!?)])`)
    if (at.test(text)) return text.replace(at, (_, before: string) => `${before}${GAP}`)
  }
  return gapped.wordType === 'adjective' ? `${GAP} ${other.lemma}` : `${other.lemma} ${GAP}`
}

/** A collocation card with what it asks and answers, from its pair and its two words. */
export function toCollocationCardView(
  card: ReviewCard,
  word: ReviewWordContent,
  partner: ReviewWordContent,
  pair: CardPair,
  /** "Hide vulgar and offensive words" hides the example (a word in it is hidden): the pair and answer stay. */
  exampleHidden = false,
): CollocationCardView {
  const gappedIsPartner = (card.gapped ?? pair.gapped) === 'partner'
  const [gapped, other] = gappedIsPartner ? [partner, word] : [word, partner]
  const source = pair.source
  return {
    answer: gapped.lemma,
    cardType: 'collocation',
    example: exampleHidden || !source.example ? null : { english: source.example.english, german: source.example.german },
    grammaticalCase: gapped.wordType === 'preposition' ? source.grammaticalCase : null,
    id: card.id,
    prompt: collocationPrompt(source.phrase, gapped, other),
    reps: card.scheduling.reps,
    slug: gapped.slug,
    wordId: card.wordId,
  }
}

/** A pattern card about an adjective's ending (#95) with what it asks, from its two words' content. */
export function toAdjectivePatternCardView(
  card: ReviewCard,
  noun: ReviewWordContent,
  adjective: ReviewWordContent,
  question: AdjectiveQuestion,
): AdjectivePatternCardView {
  return {
    adjective: { headword: adjective.headword, id: adjective.id, meanings: meaningsOf(adjective, null), slug: adjective.slug },
    cardType: 'pattern',
    id: card.id,
    meanings: meaningsOf(noun, null),
    noun: noun.headword,
    question,
    reps: card.scheduling.reps,
    slug: noun.slug,
    wordId: noun.id,
  }
}

/** A pattern card with what it asks, from its noun's content. */
export function toPatternCardView(card: ReviewCard, noun: ReviewWordContent, question: PatternQuestion): ArticlePatternCardView {
  return {
    cardType: 'pattern',
    id: card.id,
    meanings: meaningsOf(noun, null),
    question,
    reps: card.scheduling.reps,
    slug: noun.slug,
    wordId: noun.id,
  }
}

/** The example a meaning card shows when no sentence is chosen for it: its usual example. */
export function usualExample(word: ReviewWordContent, knownUpToBatch: number): ReviewExample | null {
  const mainMeaning = word.meanings[0]?.meaningId ?? null
  const withEnglish = new Set(
    word.meanings.flatMap((meaning) => (meaning.meaningId !== null && meaningText(meaning) !== null ? [meaning.meaningId] : [])),
  )
  return meaningCardExample(word.examples, mainMeaning, knownUpToBatch, (meaningId) => withEnglish.has(meaningId))
}

/** The most meanings a meaning card's answer lists. */
export const REVIEW_MEANINGS_SHOWN = 3

const auxiliaryThirdPerson: Record<string, string> = { haben: 'hat', sein: 'ist' }

/** A meaning's English: its terms, else its gloss; null when Wörter gives it none. */
const meaningText = (meaning: ReviewWordContent['meanings'][number]): null | string => {
  const text = meaning.englishTerms.length > 0 ? meaning.englishTerms.join(', ') : meaning.englishGloss
  return text && text.trim() ? text : null
}

/**
 * The meanings a meaning card's answer lists. The example's own meaning comes
 * first, so the answer always says what the example shows; when Wörter gives
 * that meaning no English, the word's English (up to `REVIEW_MEANINGS_SHOWN`
 * of it) answers for it. Then the other meanings in Wörter's order, up to
 * `REVIEW_MEANINGS_SHOWN` in all.
 */
function meaningsOf(word: ReviewWordContent, exampleMeaningId: null | string): string[] {
  const ofExample = word.meanings.find((meaning) => exampleMeaningId !== null && meaning.meaningId === exampleMeaningId)
  const wordEnglish = word.englishMeanings.slice(0, REVIEW_MEANINGS_SHOWN).join(', ')
  const first = ofExample ? (meaningText(ofExample) ?? (wordEnglish || null)) : null
  const others = word.meanings
    .filter((meaning) => meaning !== ofExample)
    .map(meaningText)
    .filter((text): text is string => text !== null)
  const meanings = first === null ? others : [first, ...others]
  return (meanings.length > 0 ? meanings : word.englishMeanings).slice(0, REVIEW_MEANINGS_SHOWN)
}

/** A meaning card's sentence chosen with shared-sentence cards on (#88). */
export interface ChosenSentence {
  banglaTranslation?: string
  english: null | string
  german: string
  id: ExampleId
  /** The meaning of the card's word it shows; null for another word's example. */
  meaningId: null | string
  segments: SentenceSegment[]
}

const banglaOf = (banglaTranslation: string | undefined) => (banglaTranslation ? { banglaTranslation } : {})

/**
 * A review card with what it asks and what it answers, from its word's
 * content. With shared-sentence cards on, a meaning card gets `sentence`:
 * the sentence chosen for it, or null for the usual example.
 */
export function toReviewCardView(
  card: ReviewCard,
  word: ReviewWordContent,
  knownUpToBatch: number,
  sentence?: ChosenSentence | null,
): ReviewCardView {
  const base: CardBase = { id: card.id, reps: card.scheduling.reps, slug: word.slug, wordId: card.wordId }

  if (card.cardType === 'gender-and-plural') {
    const asked = nounPartsAsked({
      gender: word.gender,
      irregular: false,
      partizip2: null,
      plural: word.plural,
      pluralOnly: word.pluralOnly,
      praeteritum: null,
      singularOnly: word.singularOnly,
      verbType: null,
      wordId: word.id,
      wordType: word.wordType,
    })
    return {
      ...base,
      cardType: 'gender-and-plural',
      gender: asked.gender ? `${word.gender} ${word.lemma}` : null,
      lemma: word.lemma,
      plural: asked.plural ? `die ${word.plural}` : null,
    }
  }

  if (card.cardType === 'present-forms') {
    return { ...base, cardType: 'present-forms', infinitive: word.lemma, meanings: meaningsOf(word, null) }
  }

  if (card.cardType === 'principal-parts') {
    const verb = word.verb
    const auxiliary = auxiliaryThirdPerson[verb?.auxiliaries[0] ?? '']
    const partizip2 = verb?.partizip2 ?? ''
    return {
      ...base,
      cardType: 'principal-parts',
      infinitive: word.lemma,
      partizip2: auxiliary ? `${auxiliary} ${partizip2}` : partizip2,
      praeteritum: verb?.praeteritum ?? '',
      present3sg: verb?.present3sg ?? null,
    }
  }

  if (sentence) {
    return {
      ...base,
      cardType: 'meaning',
      example: { ...banglaOf(sentence.banglaTranslation), english: sentence.english, german: sentence.german, segments: sentence.segments },
      exampleId: sentence.id,
      headword: word.headword,
      meanings: meaningsOf(word, sentence.meaningId),
    }
  }

  const example = usualExample(word, knownUpToBatch)
  return {
    ...base,
    cardType: 'meaning',
    example: example
      ? { ...banglaOf(example.banglaTranslation), english: example.englishTranslation, german: example.germanSentence, segments: example.segments }
      : null,
    // With shared-sentence cards on, the usual example is named too: the review log records it (#88).
    ...(sentence === null ? { exampleId: example?.id ?? null } : {}),
    headword: word.headword,
    meanings: meaningsOf(word, example?.meaningId ?? null),
  }
}
