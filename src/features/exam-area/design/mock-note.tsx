'use client'

import { useTranslations } from 'next-intl'
import { useTransition } from 'react'

import { Button, buttonClass, Card } from '@/components/ds'
import { Link } from '@/features/i18n/navigation'
import { skipMockExam } from '../today-actions'

/** A mock exam suggested on its rhythm (#161), apart from the plan's minutes; the learner may skip it. */
export function MockNote() {
  const t = useTranslations('ExamArea.today.mock')
  const h = useTranslations('ExamHome.today')
  const [skipping, startSkipping] = useTransition()
  return (
    <Card aria-labelledby="ed-mock-title" className="ed-stack" role="region">
      <h2 className="ds-t-title2" id="ed-mock-title">{h('nextMockTitle')}: {t('title')}</h2>
      <p className="ds-t-meta">{t('why')}</p>
      <div className="ed-form-actions">
        <Link className={buttonClass({})} href="/exam/mock">{t('take')}</Link>
        <Button disabled={skipping} onClick={() => startSkipping(() => skipMockExam())} variant="quiet">{t('skip')}</Button>
      </div>
    </Card>
  )
}
