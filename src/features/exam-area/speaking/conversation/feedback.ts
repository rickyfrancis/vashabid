import type { Payload } from 'payload'

import type { ExamKey } from '@/features/exams/registry'
import { gradeOf, type StoredSpeakingVerdict } from '../practice/grade'
import type { SpokenAnswer, StoredRecording } from '../practice/repository'
import { saidAgainViews } from '../practice/said-again'
import { conversationPurposes, type ConversationFeedback, type ConversationPurpose, type UsefulPhrase } from './types'

/**
 * Phrases for planning together that every learner gets, two a purpose, where the exam's own phrases (#147) have too
 * few. They are no phrase cards.
 */
const ownPhrases: Record<ConversationPurpose, Omit<UsefulPhrase, 'card'>[]> = {
  agree: [
    { english: 'That’s a good idea.', german: 'Das ist eine gute Idee.' },
    { english: 'Agreed. Let’s do it like that.', german: 'Einverstanden. So machen wir das.' },
  ],
  'ask-back': [
    { english: 'What do you think?', german: 'Was meinst du?' },
    { english: 'Is that all right with you?', german: 'Ist das okay für dich?' },
  ],
  disagree: [
    { english: 'I don’t think that’s so good, because …', german: 'Das finde ich nicht so gut, weil …' },
    { english: 'Hm, I’m not sure. Maybe … instead?', german: 'Hm, ich bin nicht sicher. Vielleicht lieber …?' },
  ],
  suggest: [
    { english: 'I suggest that we …', german: 'Ich schlage vor, dass wir …' },
    { english: 'How about …?', german: 'Wie wäre es mit …?' },
  ],
}

/** Phrases a purpose at most: the exam's own first. */
const PHRASES_A_PURPOSE = 3

/** The exam's own phrases for planning together, as phrase cards; then ours up to two a purpose. */
export async function usefulPhrases(payload: () => Promise<Payload>, exam: ExamKey = 'dtz-b1'): Promise<ConversationFeedback['phrases']> {
  const { docs } = await (await payload()).find({
    collection: 'exam-phrases',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    select: { english: true, german: true, purpose: true },
    sort: 'id',
    where: { and: [{ exam: { equals: exam } }, { _status: { equals: 'published' } }, { lifecycleStatus: { equals: 'active' } }, { purpose: { in: [...conversationPurposes] } }] },
  })
  return conversationPurposes.map((purpose) => {
    const cards = docs.filter((doc) => doc.purpose === purpose).map(({ english, german }) => ({ card: true, english, german }))
    const own = ownPhrases[purpose].filter(({ german }) => !cards.some((card) => card.german === german)).map((phrase) => ({ ...phrase, card: false }))
    return { phrases: [...cards, ...own.slice(0, Math.max(0, 2 - cards.length))].slice(0, PHRASES_A_PURPOSE), purpose }
  })
}

/** What the learner gets once they asked for feedback on a conversation: with AI a grade and better sentences too. */
export async function conversationFeedback(answer: SpokenAnswer, recordings: StoredRecording[], payload: () => Promise<Payload>): Promise<ConversationFeedback> {
  const grade = answer.state === 'done' && answer.verdict ? gradeOf('sprechen-3', answer.verdict as StoredSpeakingVerdict) : null
  return { again: saidAgainViews(grade?.better ?? [], recordings), grade, phrases: await usefulPhrases(payload) }
}
