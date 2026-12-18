/** Who says a turn of a conversation: the AI partner, or the learner. */
export const turnSpeakers = ['partner', 'learner'] as const
export type TurnSpeaker = (typeof turnSpeakers)[number]

/**
 * `waiting`: the partner's turn is to be asked for. `running`: it is on its way. `failed`: without a text, see `failure`.
 * A learner's turn is `done` the moment it is kept.
 */
export const turnStates = ['waiting', 'running', 'done', 'failed'] as const
export type TurnState = (typeof turnStates)[number]

/**
 * Why a conversation ended. `settled`: the partner said every point is agreed. `time`: about 6 minutes are over. `turns`:
 * the partner has had all its turns. `learner`: the learner ended it.
 */
export const conversationEndings = ['settled', 'time', 'turns', 'learner'] as const
export type ConversationEnding = (typeof conversationEndings)[number]

/**
 * Why a partner's turn failed that asking again won't change today: the learner is offered practice with another person
 * instead, and the server asks no more.
 */
export const lastingPartnerFailures = ['account-limit', 'no-consent', 'not-allowed', 'not-available', 'site-limit', 'too-large']
