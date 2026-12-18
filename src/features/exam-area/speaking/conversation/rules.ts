/** About 6 minutes, as in the exam: a turn sent after them is kept, and the partner answers no more. */
export const CONVERSATION_SECONDS = 6 * 60
/** The partner's turns of one conversation at most: each one is a request to the AI. */
export const MAX_PARTNER_TURNS = 20
/** Conversations an account may begin in a day (UTC, as the AI's days). */
export const CONVERSATIONS_PER_DAY = 5
/** Far more than anybody says in one turn of a conversation. */
export const MAX_TURN_LENGTH = 1_000
