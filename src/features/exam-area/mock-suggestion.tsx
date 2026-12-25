'use client'

import { useTranslations } from 'next-intl'
import { useTransition } from 'react'

import { Button, buttonStyles, Card } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import { skipMockExam } from './today-actions'
import { examPath } from '@/features/exams/paths'

/** A mock exam suggested on its rhythm (#161): apart from the plan's minutes, and the learner may skip it. */
export function MockSuggestion() {
  const t = useTranslations('ExamArea.today.mock')
  const [isSkipping, startSkipping] = useTransition()
  return (
    <Card aria-labelledby="mock-suggestion-title" className="space-y-3 p-4" role="region">
      <h2 className="text-lg font-semibold text-foreground" id="mock-suggestion-title">{t('title')}</h2>
      <p className="leading-7 text-muted">{t('why')}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Link className={buttonStyles({})} href={examPath('dtz-b1', 'mock')}>
          {t('take')}
        </Link>
        <Button disabled={isSkipping} onClick={() => startSkipping(() => skipMockExam())} type="button" variant="ghost">
          {t('skip')}
        </Button>
      </div>
    </Card>
  )
}
