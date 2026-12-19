'use client'

import { useLocale, useTranslations } from 'next-intl'

import { PlayerFrame } from '@/components/player/player-frame'
import { CheckedQuestion } from '../player/question'
import { MockResult } from './mock-result'
import type { MockResultView } from './types'

/** The result of a mock exam in the player of the new design (#177): the same content, its items with marked keys. */
export function MockResultPlayer({ result }: { result: MockResultView }) {
  const t = useTranslations('ExamMock.result')
  const locale = useLocale()
  return (
    <PlayerFrame area="neutral" onLeave="/exam/results" title={t('title')} titleLang={locale}>
      <div className="ds-pl-column">
        <MockResult Item={CheckedQuestion} result={result} withTitle={false} />
      </div>
    </PlayerFrame>
  )
}
