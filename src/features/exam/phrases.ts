/**
 * Exam phrases (#147): phrases for a purpose in a letter or a conversation, from the exam bundle. The purposes and
 * registers are fixed here, so that the interface can name them in every language; the phrases themselves stay German
 * with their English.
 */
export const examPhrasePurposes = [
  'open-letter',
  'close-letter',
  'complain',
  'apologise',
  'ask-information',
  'ask-back',
  'appointment',
  'suggest',
  'agree',
  'disagree',
  'refuse',
  'give-reason',
  'describe-photo',
] as const
export type ExamPhrasePurpose = (typeof examPhrasePurposes)[number]

/** Whom a phrase is for: people one says *Sie* to, *du* to, or both. */
export const examPhraseRegisters = ['formal', 'informal', 'both'] as const
export type ExamPhraseRegister = (typeof examPhraseRegisters)[number]

export interface ExamPhrase {
  english: string
  /** One German sentence that uses the phrase. */
  example: string
  german: string
  purpose: ExamPhrasePurpose
  register: ExamPhraseRegister
}
