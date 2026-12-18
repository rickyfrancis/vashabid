'use client'

import { useTranslations } from 'next-intl'

import { Card } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import type { ConversationFeedback, ConversationState } from './types'

/** Feedback without AI: the conversation as it was, and phrases for planning together. */
export function ConversationFeedbackView({ conversation, feedback }: { conversation: ConversationState; feedback: ConversationFeedback }) {
  const t = useTranslations('ExamConversation')
  const hasCards = feedback.phrases.some(({ phrases }) => phrases.some(({ card }) => card))
  return (
    <>
      <Card className="space-y-3 p-5">
        <h2 className="font-display text-2xl font-semibold text-foreground">{t('feedback.conversation')}</h2>
        <ol className="space-y-2">
          {conversation.turns.filter(({ state }) => state === 'done').map((turn) => (
            <li key={turn.index}>
              <p className="text-sm font-semibold text-muted">{turn.speaker === 'learner' ? t('you') : t('partner')}</p>
              <p className="break-words leading-7" lang="de">{turn.text}</p>
            </li>
          ))}
        </ol>
      </Card>
      {feedback.phrases.length > 0 ? (
        <Card className="space-y-3 p-5">
          <h2 className="font-display text-2xl font-semibold text-foreground">{t('phrases.title')}</h2>
          <p className="leading-7">{t('phrases.intro')}</p>
          {feedback.phrases.map(({ phrases, purpose }) => (
            <section className="space-y-1" key={purpose}>
              <h3 className="font-semibold text-foreground">{t(`phrases.purposes.${purpose}`)}</h3>
              <ul className="space-y-1">
                {phrases.map(({ english, german }) => (
                  <li key={german}>
                    <span className="font-semibold" lang="de">{german}</span> <span className="text-muted">{english}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {hasCards ? <Link className="font-semibold text-brand-800 underline underline-offset-4 dark:text-brand-200" href="/review">{t('phrases.cards')}</Link> : null}
        </Card>
      ) : null}
    </>
  )
}
