import { ExternalLink } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'

import { buttonStyles, Card } from '@/components/ui'
import { examParts, examTopics, type ExamTopic } from '@/features/exam/parts'
import { levelAreaPoints } from '@/features/exam/scoring'
import { Link } from '@/features/i18n/navigation'
import { ExamPageFrame } from './exam-page-frame'
import type { ItemTaskOverview } from './item-tasks/service'
import { listeningParts, type ListeningPart } from './listening/types'
import { readingParts, type ReadingPart } from './reading/types'
import type { Practised, PractisedSpeakingTask } from './speaking/order'
import { PractiseSwitch } from './learning/practise-switch'
import { partsWithMaterial, type WritingMaterial } from './learning/parts'
import { writingHref } from './study/progress'
import { TopicIdea } from './study/topic-idea'
import { speakingParts, type SpeakingPart } from './speaking/run'
import { AnswerSheetCard } from './sheets/ui/practise-card'
import type { OpenSheet } from './sheets/types'
import type { ListedWritingTask } from './writing/types'
import { examPath } from '@/features/exams/paths'

/** The makers' page with their practice exams: linked to, never copied. */
const OFFICIAL_PRACTICE =
  'https://www.gast.de/de/forschung-entwicklung/entwicklung/auftraege/deutsch-test-fuer-zuwanderer-dtz/der-dtz-auf-einen-blick'

export function PractisePageContent({ letters, listening, mock = null, reading, sheets = [], study = null, tasks }: {
  letters: ListedWritingTask[]
  listening: ItemTaskOverview
  /** The mock exam that is open (#151), to go on with. */
  mock?: null | number
  reading: ItemTaskOverview
  /** The open answer sheets of tests from outside (#256). */
  sheets?: OpenSheet[]
  /** What Schreiben has to learn from (#206): a link to Learning under Schreiben, where there is anything. */
  study?: null | WritingMaterial
  tasks: PractisedSpeakingTask[]
}) {
  const t = useTranslations('ExamArea.practise')
  const locale = useLocale()

  return (
    <ExamPageFrame title={t('title')}>
      <PractiseSwitch current="practise" older />
      <section aria-labelledby="mock-title" className="space-y-3">
        <div>
          <h2 className="font-display text-2xl font-semibold text-foreground" id="mock-title">{t('mockTitle')}</h2>
          <p className="mt-1 leading-7 text-muted">{t('mockIntro')}</p>
        </div>
        <Link className={buttonStyles({ className: 'w-full', size: 'lg', variant: mock === null ? 'secondary' : 'primary' })} href={mock === null ? examPath('dtz-b1', 'mock') : examPath('dtz-b1', 'mock', mock)}>
          {t(mock === null ? 'mockLink' : 'mockGoOn')}
        </Link>
      </section>
      <ItemArea area="reading" overview={reading} />
      <ItemArea area="listening" overview={listening} />

      <section aria-labelledby="writing-title" className="space-y-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-foreground" id="writing-title">{t('writingTitle')}</h2>
          <p className="mt-1 leading-7 text-muted">{t(letters.length > 0 ? 'writingIntro' : 'writingNone')}</p>
        </div>
        {letters.length > 0 ? <LetterCard letters={letters} /> : null}
        {study && partsWithMaterial({ schreiben: study }).length > 0 ? <StudyCard progress={study.letters} /> : null}
      </section>

      <section aria-labelledby="speaking-title" className="space-y-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-foreground" id="speaking-title">{t('speakingTitle')}</h2>
          <p className="mt-1 leading-7 text-muted">{t(tasks.length > 0 ? 'speakingIntro' : 'noTasks')}</p>
        </div>
        {tasks.length > 0
          ? speakingParts.map((part) => <PartCard area="speaking" key={part} part={part} tasks={tasks.filter((task) => task.part === part)} />)
          : null}
      </section>

      <AnswerSheetCard open={sheets} />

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
        <a className={buttonStyles({ className: 'mt-3', variant: 'secondary' })} href={`/${locale}${examPath('dtz-b1', 'voice-samples')}`}>
          {t('voiceLink')}
        </a>
      </section>
    </ExamPageFrame>
  )
}

const itemAreas = {
  listening: { german: 'Hören', none: 'noListeningTasks', parts: listeningParts, intro: 'listeningIntro', title: 'listeningTitle' },
  reading: { german: 'Lesen', none: 'noReadingTasks', parts: readingParts, intro: 'readingIntro', title: 'readingTitle' },
} as const

/** Reading (#139) or listening (#146): what is begun, what is due again, and a task of each part. */
function ItemArea({ area, overview }: { area: keyof typeof itemAreas; overview: ItemTaskOverview }) {
  const t = useTranslations('ExamArea.practise')
  const { german, intro, none, parts, title } = itemAreas[area]
  const titleId = `${area}-title`
  const againId = `${area}-again-title`

  return (
    <section aria-labelledby={titleId} className="space-y-4">
      <div>
        <h2 className="font-display text-2xl font-semibold text-foreground" id={titleId}>
          {t(title)} <span className="text-base font-normal text-muted" lang="de">({german})</span>
        </h2>
        <p className="mt-1 leading-7 text-muted">{t(overview.tasks.length > 0 ? intro : none)}</p>
      </div>
      {overview.open.map(({ attempt, part }) => (
        <Link className={buttonStyles({ className: 'w-full', size: 'lg' })} href={examPath('dtz-b1', 'practise', area, 'attempt', attempt)} key={attempt}>
          {t('goOnLabel', { part: examParts[part].label })}
        </Link>
      ))}
      {overview.again.length > 0 ? (
        <Card className="p-4">
          <h3 className="text-lg font-semibold text-foreground" id={againId}>{t('againTitle')}</h3>
          <ul aria-labelledby={againId} className="divide-y divide-border">
            {overview.again.map(({ id, items, part, topic }) => (
              <li key={id}>
                <Link className="flex min-h-12 items-center justify-between gap-3 py-2" href={examPath('dtz-b1', 'practise', area, id)}>
                  <span className="font-semibold text-foreground underline underline-offset-4" lang="de">{examParts[part].label}: {examTopics[topic]}</span>
                  <span className="shrink-0 text-sm text-muted">{t('againItems', { count: items })}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {overview.tasks.length > 0
        ? parts.map((part) => <PartCard area={area} key={part} part={part} tasks={overview.tasks.filter((task) => task.part === part)} />)
        : null}
      {area === 'listening' && overview.tasks.length > 0 ? <DictationLink /> : null}
    </section>
  )
}

function DictationLink() {
  const t = useTranslations('ExamDictation')
  return (
    <Link className={buttonStyles({ className: 'w-full', size: 'lg', variant: 'secondary' })} href={examPath('dtz-b1', 'practise', 'dictation')}>
      {t('practiseLink')}
    </Link>
  )
}

/** The letter tasks: the one to go on with or to do next, and all of them in the same order (#140). */
function LetterCard({ letters }: { letters: ListedWritingTask[] }) {
  const t = useTranslations('ExamArea.practise')
  const { label } = examParts.schreiben
  const [first] = letters
  const hrefOf = (id: number) => examPath('dtz-b1', 'practise', 'writing', id)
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
          {letters.map(({ id, points, pointsBy, status, topic, topicIdea }) => (
            <li key={id}>
              <Link className="flex min-h-12 items-center justify-between gap-3 py-2" href={hrefOf(id)}>
                <span className="min-w-0">
                  <span className="font-semibold text-foreground underline underline-offset-4" lang="de">{examTopics[topic]}</span>{topicIdea ? <> <TopicIdea source={topicIdea} /></> : null}
                </span>
                <span className="text-right text-sm text-muted">
                  {t(`writingStatus.${status}`)}
                  {points === null ? null : ` · ${t(pointsBy === 'person' ? 'writingPointsByPerson' : 'writingPoints', { max, points })}`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </details>
    </Card>
  )
}

/** One part of the exam: the task to do next, and all of them in the same order. */
function PartCard({ area, part, tasks }: { area: 'listening' | 'reading' | 'speaking'; part: ListeningPart | ReadingPart | SpeakingPart; tasks: Practised<{ id: number; topic: ExamTopic }>[] }) {
  const t = useTranslations('ExamArea.practise')
  const titleId = `${part}-title`
  const { label } = examParts[part]
  const [first] = tasks
  const hrefOf = (id: number) => examPath('dtz-b1', 'practise', area, id)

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

/** A short link to Learning → Schreiben (#206), with what has been studied. */
function StudyCard({ progress }: { progress: WritingMaterial['letters'] }) {
  const t = useTranslations('ExamStudy')
  const l = useTranslations('ExamLearning')
  return (
    <Card className="p-4">
      <Link className="flex min-h-12 items-center justify-between gap-3" href={writingHref}>
        <span className="text-lg font-semibold text-foreground underline underline-offset-4">{l.rich('writingLink', { de: (words) => <span lang="de">{words}</span> })}</span>
        {progress.total > 0 ? <span className="text-sm text-muted">{t('entryProgress', { studied: String(progress.studied), total: String(progress.total) })}</span> : null}
      </Link>
    </Card>
  )
}
