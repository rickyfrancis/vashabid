import { askPage } from '../../ask-page'
import type { CheckRequest, CheckResult, CheckView } from './types'

const ask = <T,>(request: CheckRequest): Promise<T> => askPage<T>('learning/writing/requests', request)

// Each names the account that the page was made for (`account`): the server does nothing for another one.

/** The learner's checked letters for a study letter, and whether they can have one checked; null when there is no such letter. */
export const readChecks = (account: number, letter: string) => ask<CheckView | null>({ account, letter, what: 'read' })
/** `take` names the attempt: sent again under the same name, it is kept once. */
export const checkLetter = (account: number, letter: string, text: string, take: string) =>
  ask<{ kind: CheckResult; view: CheckView | null }>({ account, letter, take, text, what: 'check' })
export const checkAgain = (account: number, letter: string, attempt: number) => ask<CheckView | null>({ account, attempt, letter, what: 'again' })
