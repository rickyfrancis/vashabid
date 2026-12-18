/**
 * About 6 minutes, as in the exam. Then the conversation ends the next time anything touches it (the page at 0:00 too),
 * and the partner answers no more; a turn sent before anything did is kept.
 */
export const CONVERSATION_SECONDS = 6 * 60
/** The requests for the partner's turns of one conversation at most, each one asked again included. */
export const MAX_PARTNER_TURNS = 20
/** How often the learner may ask again for one partner's turn that failed; then it has failed for good (fix 1). */
export const MAX_ASKS_AGAIN = 2
/** The most of one partner's turn that is kept, cut after a sentence: one or two short sentences are far less (fix 1). */
export const MAX_PARTNER_TEXT = 600
/** The latest turns that go with a request for the partner's next one, so that a request stays small (fix 1). */
export const HISTORY_TURNS = 16
/** Conversations an account may begin in a day (UTC, as the AI's days). */
export const CONVERSATIONS_PER_DAY = 5
/** Far more than anybody says in one turn of a conversation. */
export const MAX_TURN_LENGTH = 1_000
