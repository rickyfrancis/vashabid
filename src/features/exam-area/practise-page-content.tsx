import { ExternalLink } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'

import { buttonStyles, Card } from '@/components/ui'
import { examParts, examTopics } from '@/features/exam/parts'
import { levelAreaPoints } from '@/features/exam/scoring'
import { Link } from '@/features/i18n/navigation'
import { ExamPageFrame } from './exam-page-frame'
import type { PractisedSpeakingTask } from './speaking/order'
import { speakingParts, type SpeakingPart } from './speaking/run'
import type { ListedWritingTask } from './writing/types'

/** The makers' page with their practice exams: linked to, never copied. */
const OFFICIAL_PRACTICE =
  'https://www.gast.de/de/forschung-entwicklung/entwicklung/auftraege/deutsch-test-fuer-zuwanderer-dtz/der-dtz-auf-einen-blick'

export function PractisePageContent({ letters, tasks }: { letters: ListedWritingTask[]; tasks: PractisedSpeakingTask[] }) {
  const t = useTranslations('ExamArea.practise')
  const locale = useLocale()

  return (
    <ExamPageFrame title={t('title')}>
      <section aria-labelledby="writing-title" className="space-y-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-foreground" id="writing-title">{t('writingTitle')}</h2>
          <p className="mt-1 leading-7 text-muted">{t(letters.length > 0 ? 'writingIntro' : 'writingNone')}</p>
        </div>
        {letters.length > 0 ? <LetterCard letters={letters} /> : null}
      </section>

      <section aria-labelledby="speaking-title" className="space-y-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-foreground" id="speaking-title">{t('speakingTitle')}</h2>
          <p className="mt-1 leading-7 text-muted">{t(tasks.length > 0 ? 'speakingIntro' : 'noTasks')}</p>
        </div>
        {tasks.length > 0
          ? speakingParts.map((part) => <PartCard key={part} part={part} tasks={tasks.filter((task) => task.part === part)} />)
          : null}
      </section>

      <section aria-labelledby="official-title">
        <h2 className="font-display text-2xl font-semibold text-foreground" id="official-title">{t('officialTitle')}</h2>
        <p className="mt-1 leading-7 text-muted">{t('officialIntro')}</p>
        <a className={buttonStyles({ className: 'mt-3', variant: 'secondary' })} href={OFFICIAL_PRACTICE} rel="noopener noreferrer" target="_blank">
          {t('officialLink')}
          <ExternalLink aria-hidden="true" size={16} />
          <span className="sr-only"> ({t('opensInNewTab')})</span>
        </a>
      </section>

      <section aria-labelledby="voice-title">
        <h2 className="font-display text-2xl font-semibold text-foreground" id="voice-title">{t('voiceTitle')}</h2>
        <p className="mt-1 leading-7 text-muted">{t('voiceIntro')}</p>
        {/* Not a `Link`: only a page that is loaded by its own address may ask for the microphone (`recordingPages`). */}
        <a className={buttonStyles({ className: 'mt-3', variant: 'secondary' })} href={`/${locale}/exam/voice-samples`}>
          {t('voiceLink')}
        </a>
      </section>
    </ExamPageFrame>
  )
}

/** The letter tasks: the one to go on with or to do next, and all of them in the same order (#140). */
function LetterCard({ letters }: { letters: ListedWritingTask[] }) {
  const t = useTranslations('ExamArea.practise')
  const { label } = examParts.schreiben
  const [first] = letters
  const hrefOf = (id: number) => `/exam/practise/writing/${id}`
  const { max } = levelAreaPoints.schreiben

  return (
    <Card aria-labelledby="schreiben-title" className="p-4" role="region">
      <div className="flex items-center justify-between gap-3">
        <h3 className="min-w-0" id="schreiben-title">
          <span className="block text-sm font-semibold text-muted" lang="de">{label}</span>
          <span className="block text-lg font-semibold text-foreground">{t('writingPart')}</span>
        </h3>
        {first.isRetired && first.status === 'done' ? null : <Link
          aria-label={t(first.status === 'open' ? 'goOnLabel' : 'startLabel', { part: label })}
          className={buttonStyles({ className: 'shrink-0', size: 'lg' })}
          href={hrefOf(first.id)}
        >
          {t(first.status === 'open' ? 'goOn' : first.status === 'done' ? 'again' : 'start')}
        </Link>}
      </div>
      <details className="mt-2">
        <summary className="cursor-pointer py-3 text-sm font-semibold text-brand-700 dark:text-brand-300">
          {t('allTasks', { count: letters.length })}
        </summary>
        <ul className="divide-y divide-border">
          {letters.map(({ id, points, status, topic }) => (
            <li key={id}>
              <Link className="flex min-h-12 items-center justify-between gap-3 py-2" href={hrefOf(id)}>
                <span className="font-semibold text-foreground underline underline-offset-4" lang="de">{examTopics[topic]}</span>
                <span className="text-right text-sm text-muted">
                  {t(`writingStatus.${status}`)}
                  {points === null ? null : ` · ${t('writingPoints', { max, points })}`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </details>
    </Card>
  )
}

/** One part of *Sprechen*: the task to do next, and all of them in the same order. */
function PartCard({ part, tasks }: { part: SpeakingPart; tasks: PractisedSpeakingTask[] }) {
  const t = useTranslations('ExamArea.practise')
  const titleId = `${part}-title`
  const { label } = examParts[part]
  const [first] = tasks
  const hrefOf = (id: number) => `/exam/practise/speaking/${id}`

  return (
    <Card aria-labelledby={titleId} className="p-4" role="region">
      <div className="flex items-center justify-between gap-3">
        <h3 className="min-w-0" id={titleId}>
          <span className="block text-sm font-semibold text-muted" lang="de">{label}</span>
          <span className="block text-lg font-semibold text-foreground">{t(`parts.${part}`)}</span>
        </h3>
        {first ? (
          <Link aria-label={t('startLabel', { part: label })} className={buttonStyles({ className: 'shrink-0', size: 'lg' })} href={hrefOf(first.id)}>
            {t(first.timesDone > 0 ? 'again' : 'start')}
          </Link>
        ) : null}
      </div>
      {first ? (
        <details className="mt-2">
          <summary className="cursor-pointer py-3 text-sm font-semibold text-brand-700 dark:text-brand-300">
            {t('allTasks', { count: tasks.length })}
          </summary>
          <ul className="divide-y divide-border">
            {tasks.map(({ id, timesDone, topic }) => (
              <li key={id}>
                <Link className="flex min-h-12 items-center justify-between gap-3 py-2" href={hrefOf(id)}>
                  <span className="font-semibold text-foreground underline underline-offset-4" lang="de">{examTopics[topic]}</span>
                  <span className="shrink-0 text-sm text-muted">{timesDone > 0 ? t('timesDone', { count: timesDone }) : t('notDone')}</span>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      ) : (
        <p className="mt-2 text-sm text-muted">{t('noTasksInPart')}</p>
      )}
    </Card>
  )
}
