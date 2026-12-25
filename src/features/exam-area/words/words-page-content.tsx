import { ChevronRight } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { buttonStyles, Card } from '@/components/ui'
import { examTopics } from '@/features/exam/parts'
import { Link } from '@/features/i18n/navigation'
import { ExamPageFrame } from '../exam-page-frame'
import { ExamPathForm } from './exam-path-form'
import type { ExamWordsOverview, TopicKey } from './types'
import { examPath as examAddress } from '@/features/exams/paths'

/** An exam topic's name: German, as the exam has it; "Other topics" in the interface's language. */
export function TopicName({ topic }: { topic: TopicKey }) {
  const t = useTranslations('ExamArea.words')
  return topic === 'other' ? <>{t('other')}</> : <span lang="de">{examTopics[topic]}</span>
}

/** The Words page of the exam area (#145): the exam topics with what is learnt, the review, the quick check and the exam path. */
export function WordsPageContent({ examPath, overview }: { examPath: boolean; overview: ExamWordsOverview | null }) {
  const t = useTranslations('ExamArea.words')

  return (
    <ExamPageFrame intro={overview ? t('intro') : t('noList')} title={t('title')}>
      <div className="flex flex-wrap gap-3">
        <Link className={buttonStyles({ size: 'lg' })} href="/review">
          {t('review')}
        </Link>
        {overview ? (
          <Link className={buttonStyles({ size: 'lg', variant: 'secondary' })} href={examAddress('dtz-b1', 'words', 'check')}>
            {t('checkPath')}
          </Link>
        ) : null}
      </div>

      {overview ? (
        <>
          <section aria-labelledby="exam-topics-title" className="space-y-3">
            <div>
              <h2 className="font-display text-2xl font-semibold text-foreground" id="exam-topics-title">
                {t('topicsTitle')}
              </h2>
              <p className="mt-1 leading-7 text-muted">{t('summary', { known: overview.known, learnt: overview.learnt, total: overview.total })}</p>
            </div>
            <Card className="px-4">
              <ul className="divide-y divide-border">
                {overview.topics.map(({ known, learnt, topic, total }) => (
                  <li key={topic}>
                    <Link className="flex min-h-14 items-center justify-between gap-3 py-3" href={examAddress('dtz-b1', 'words', topic)}>
                      <span className="min-w-0">
                        <span className="block font-semibold text-foreground underline underline-offset-4">
                          <TopicName topic={topic} />
                        </span>
                        <span className="block text-sm text-muted">
                          {t('topicProgress', { learnt, total })} · {t('topicKnown', { count: known })}
                        </span>
                      </span>
                      <ChevronRight aria-hidden="true" className="shrink-0 text-muted" size={18} />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          </section>

          <section aria-labelledby="quick-check-title" className="space-y-2">
            <h2 className="font-display text-2xl font-semibold text-foreground" id="quick-check-title">
              {t('checkTitle')}
            </h2>
            <p className="leading-7 text-muted">{t('checkIntro')}</p>
          </section>

          <ExamPathForm examPath={examPath} />
        </>
      ) : null}
    </ExamPageFrame>
  )
}
