import type { Payload } from 'payload'

import type { SpokenAnswer, StoredRecording } from '../practice/repository'
import type { StoredTurn } from './repository'
import type { ConversationFeedback } from './types'

/** What the learner gets once they asked for feedback on a conversation. */
export async function conversationFeedback(
  _answer: SpokenAnswer,
  _turns: StoredTurn[],
  _recordings: StoredRecording[],
  _payload: () => Promise<Payload>,
): Promise<ConversationFeedback> {
  return { again: [], grade: null, phrases: [] }
}
