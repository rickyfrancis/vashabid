import { askPage } from '../../ask-page'
import type { HandInResult } from '../practice/types'
import type { BeginResult, ConversationRequest, ConversationView, SendResult } from './types'

type View = { view: ConversationView | null }
const ask = <T,>(request: ConversationRequest): Promise<T> => askPage<T>('speaking/conversations', request, { keep: request.what === 'send' })

// Each names the account that the page was made for (`account`): the server does nothing for another one.

export const readConversation = (account: number, task: number) => ask<View>({ account, task, what: 'read' })
export const beginConversation = (account: number, task: number, opener: 'learner' | 'partner') =>
  ask<View & BeginResult>({ account, opener, task, what: 'begin' })
export const sendTurn = (account: number, task: number, turn: { answer: number; index: number; recording: null | number; take: string; text: string }) =>
  ask<View & SendResult>({ account, ...turn, task, what: 'send' })
export const askPartnerAgain = (account: number, task: number, answer: number, index: number) => ask<View>({ account, answer, index, task, what: 'ask-again' })
export const endConversation = (account: number, task: number, answer: number) => ask<View>({ account, answer, task, what: 'end' })
export const handInConversation = (account: number, task: number, answer: number) => ask<View & HandInResult>({ account, answer, task, what: 'hand-in' })
export const gradeConversationAgain = (account: number, task: number, answer: number) => ask<View>({ account, answer, task, what: 'grade-again' })
