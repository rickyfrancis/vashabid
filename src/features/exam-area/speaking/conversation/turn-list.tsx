'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'

import { cn } from '@/lib/cn'
import { ActionButton } from '../../writing/action-button'
import { PartnerModeLink } from './partner-mode-link'
import { askPartnerAgain } from './requests'
import { lastingPartnerFailures } from './states'
import type { ConversationState, ConversationView, TurnView } from './types'

/**
 * The turns so far, the oldest first. A screen reader hears each new turn of the partner once, from a region of its own:
 * not the turns that were there when the page was opened.
 */
export function TurnList({ account, conversation, onView, task }: {
  account: number
  conversation: ConversationState
  onView: (next: { view: ConversationView | null }) => void
  task: number
}) {
  const t = useTranslations('ExamConversation')
  const said = conversation.turns.filter(({ speaker, state }) => speaker === 'partner' && state === 'done')
  const [seenAtOpen] = useState(() => said.at(-1)?.index ?? -1)
  const latest = said.at(-1)
  const announced = latest && latest.index > seenAtOpen ? latest.text : ''

  return (
    <>
      <ol aria-label={t('turns')} className="space-y-3">
        {conversation.turns.map((turn) => (
          <li className={cn('max-w-[85%] rounded-2xl px-4 py-3', turn.speaker === 'learner' ? 'ml-auto bg-brand-50 dark:bg-brand-950' : 'border border-border-strong')} key={turn.index}>
            <p className="text-sm font-semibold text-muted">{turn.speaker === 'learner' ? t('you') : t('partner')}</p>
            <Turn account={account} answer={conversation.id} hasEnded={conversation.ending !== null} onView={onView} task={task} turn={turn} />
          </li>
        ))}
      </ol>
      <div aria-label={t('partnerSays')} aria-live="polite" className="sr-only" role="status">{announced}</div>
    </>
  )
}

/**
 * A turn. One of the partner that failed says why, and what the learner can do: ask again, while that may help and the
 * conversation goes on; or else practise with another person. After the end, nothing (fix 1, 6).
 */
function Turn({ account, answer, hasEnded, onView, task, turn }: {
  account: number
  answer: number
  hasEnded: boolean
  onView: (next: { view: ConversationView | null }) => void
  task: number
  turn: TurnView
}) {
  const t = useTranslations('ExamConversation')
  if (turn.state === 'done') return <p className="break-words text-lg leading-7 text-foreground" lang="de">{turn.text}</p>
  if (turn.state !== 'failed') return <p className="leading-7 text-muted">{t('thinking')}</p>
  const reason = `partnerFailure.${turn.failure}` as 'partnerFailure.failed'
  return (
    <div className="space-y-2">
      <p className="font-semibold text-error dark:text-accent-300">{t('partnerFailure.title')}</p>
      <p className="leading-7">{t(t.has(reason) ? reason : 'partnerFailure.failed')}</p>
      {turn.canAskAgain ? (
        <ActionButton<{ view: ConversationView | null }> onAct={() => askPartnerAgain(account, task, answer, turn.index)} onView={onView} variant="secondary">{t('partnerFailure.again')}</ActionButton>
      ) : hasEnded ? null : (
        <>
          {lastingPartnerFailures.includes(turn.failure ?? '') ? null : <p className="leading-7">{t('partnerFailure.noMore')}</p>}
          <p className="leading-7">
            {t('partnerFailure.instead')} <PartnerModeLink task={task} />
          </p>
        </>
      )}
    </div>
  )
}
