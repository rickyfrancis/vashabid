'use client'

import { useLocale, useTranslations } from 'next-intl'

import { PlayerFrame } from '@/components/player/player-frame'
import { CheckedQuestion } from '../player/question'
import { useArrival } from '../speaking/use-arrival'
import { MockResult } from './mock-result'
import type { MockResultView } from './types'
import { examPath } from '@/features/exams/paths'

/** The result of a mock exam in the player of the new design (#177): the same content, its items with marked keys. */
export function MockResultPlayer({ result }: { result: MockResultView }) {
  const t = useTranslations('ExamMock.result')
  const locale = useLocale()
  // The hand-in or the end of the time brings it in place of the last part: the focus goes to it.
  const heading = useArrival<HTMLHeadingElement>()
  return (
    <PlayerFrame area="neutral" onLeave={examPath('dtz-b1', 'results')} title={t('title')} titleLang={locale} titleRef={heading}>
      <div className="ds-pl-column">
        <MockResult Item={CheckedQuestion} result={result} withTitle={false} />
      </div>
    </PlayerFrame>
  )
}
