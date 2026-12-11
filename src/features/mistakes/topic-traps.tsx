'use client'

import { AlertTriangle, PenLine } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import { MarkedSentence, MistakeCard } from './mistake-card'
import type { TopicTrapsViewModel } from './types'

function SectionHeading({
  description,
  eyebrow,
  icon,
  id,
  title,
}: {
  description: string
  eyebrow: string
  icon: ReactNode
  id: string
  title: string
}) {
  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-800 dark:text-brand-200">{eyebrow}</p>
      <div className="mt-3 flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-error/10 text-error">{icon}</span>
        <h2 className="font-display text-3xl font-semibold tracking-tight text-foreground" id={id}>
          {title}
        </h2>
      </div>
      <p className="mt-3 max-w-3xl text-base leading-relaxed text-muted">{description}</p>
    </div>
  )
}

/**
 * A grammar topic page's traps (#33): its common mistakes from Wörter, and
 * real learner errors labelled with the topic, by CEFR level.
 */
export function TopicTraps({ traps }: { traps: TopicTrapsViewModel }) {
  const t = useTranslations('Mistakes')
  if (traps.mistakes.length === 0 && traps.learnerErrors.length === 0) return null

  return (
    <>
      {traps.mistakes.length > 0 ? (
        <section aria-labelledby="topic-common-mistakes" data-testid="topic-common-mistakes">
          <SectionHeading
            description={t('commonMistakesDescription')}
            eyebrow={t('commonMistakesEyebrow')}
            icon={<AlertTriangle aria-hidden="true" size={18} strokeWidth={1.8} />}
            id="topic-common-mistakes"
            title={t('commonMistakesTitle')}
          />
          <ul className="mt-6 grid gap-3">
            {traps.mistakes.map((mistake) => (
              <li key={mistake.id}>
                <MistakeCard mistake={mistake} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {traps.learnerErrors.length > 0 ? (
        <section aria-labelledby="topic-learner-errors" data-testid="topic-learner-errors">
          <SectionHeading
            description={t('learnerErrorsDescription')}
            eyebrow={t('learnerErrorsEyebrow')}
            icon={<PenLine aria-hidden="true" size={18} strokeWidth={1.8} />}
            id="topic-learner-errors"
            title={t('learnerErrorsTitle')}
          />
          <div className="mt-6 grid gap-6">
            {traps.learnerErrors.map(({ examples, level }) => (
              <div key={level}>
                <h3 className="font-display text-xl font-semibold text-foreground">{level}</h3>
                <ul className="mt-3 grid gap-3">
                  {examples.map((example, index) => (
                    <li className="rounded-2xl border border-border bg-surface p-5 shadow-sm" key={index}>
                      <p className="text-lg leading-relaxed text-foreground">
                        <span className="sr-only">{t('learnerSentenceLabel')}: </span>
                        <MarkedSentence parts={example.learner} testID="learner-sentence" />
                      </p>
                      <p className="mt-2 text-base text-foreground">
                        <span className="text-sm font-semibold uppercase tracking-wide text-muted">
                          {t('correctedLabel')}
                        </span>{' '}
                        <span lang="de">{example.corrected}</span>
                      </p>
                      {example.per100Words === null ? (
                        <p className="mt-2 text-sm text-muted">{example.errorType}</p>
                      ) : (
                        <p className="mt-2 text-sm text-muted">
                          {t('errorRate', { errorType: example.errorType, level, rate: example.per100Words })}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </>
  )
}
