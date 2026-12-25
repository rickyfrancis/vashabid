import { useLocale, useTranslations } from 'next-intl'

import { buttonStyles, Card } from '@/components/ui'
import { examTopics } from '@/features/exam/parts'
import { Link } from '@/features/i18n/navigation'
import { ExamPageFrame } from '../exam-page-frame'
import type { TopicKey, TopicWord } from './types'
import { examPath } from '@/features/exams/paths'

/** One exam topic's list words (#145), the most frequent first, with their meaning and where the learner stands. */
export function TopicPageContent({ topic, words }: { topic: TopicKey; words: TopicWord[] }) {
  const t = useTranslations('ExamArea.words')
  const locale = useLocale()

  return (
    <ExamPageFrame
      intro={words.length > 0 ? t('topicCount', { count: words.length }) : t('noWords')}
      lang={topic === 'other' ? undefined : 'de'}
      title={topic === 'other' ? t('other') : examTopics[topic]}
    >
      <div className="flex flex-wrap gap-3">
        {words.length > 0 ? (
          <Link className={buttonStyles({ size: 'lg' })} href={`${examPath('dtz-b1', 'words', 'check')}?from=${topic}`}>
            {t('checkTopic')}
          </Link>
        ) : null}
        <Link className={buttonStyles({ size: 'lg', variant: 'secondary' })} href={examPath('dtz-b1', 'words')}>
          {t('allTopics')}
        </Link>
      </div>
      {words.length > 0 ? (
        <Card className="px-4">
          <ul className="divide-y divide-border">
            {words.map(({ bangla, english, headword, id, slug, stage }) => {
              const meaning = locale === 'bn' && bangla ? { lang: 'bn', text: bangla } : english ? { lang: 'en', text: english } : null
              return (
                <li className="flex min-h-14 items-center justify-between gap-3 py-3" key={id}>
                  <span className="min-w-0">
                    <Link className="font-semibold text-foreground underline underline-offset-4" href={`/words/${slug}`}>
                      <span lang="de">{headword}</span>
                    </Link>
                    <span className="block text-sm text-muted" lang={meaning?.lang}>
                      {meaning?.text ?? t('noMeaning')}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm font-semibold text-muted">{t(`stage.${stage}`)}</span>
                </li>
              )
            })}
          </ul>
        </Card>
      ) : null}
    </ExamPageFrame>
  )
}
