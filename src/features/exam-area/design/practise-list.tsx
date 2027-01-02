'use client'

import { ChevronRight, ExternalLink, FileCheck2 } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useId, useState } from 'react'


import { buttonClass, Card } from '@/components/ds'
import { examParts, examTopics, type ExamPart, type ExamTopic } from '@/features/exam/parts'
import { levelAreaPoints } from '@/features/exam/scoring'
import { Link } from '@/features/i18n/navigation'
import type { ItemTaskOverview } from '../item-tasks/service'
import { listeningParts } from '../listening/types'
import { readingParts } from '../reading/types'
import type { PractisedSpeakingTask } from '../speaking/order'
import { speakingParts } from '../speaking/run'
import { TopicIdea } from '../study/topic-idea'
import type { ListedWritingTask } from '../writing/types'
import { partsWithMaterial, type WritingMaterial } from '../learning/parts'
import { writingHref } from '../study/progress'
import { areaClass, AreaTile, type DesignArea } from './areas'
import { partsSummary } from '../sheets/parts-summary'
import { SheetLink } from '../sheets/ui/sheet-link'
import type { OpenSheet } from '../sheets/types'
import { examPath } from '@/features/exams/paths'

/** The makers' page with their practice exams: linked to, never copied. */
const OFFICIAL_PRACTICE =
  'https://www.gast.de/de/forschung-entwicklung/entwicklung/auftraege/deutsch-test-fuer-zuwanderer-dtz/der-dtz-auf-einen-blick'

const filters = ['all', 'lesen', 'hoeren', 'schreiben', 'sprechen'] as const
type Filter = (typeof filters)[number]
const german: Record<Exclude<Filter, 'all'>, string> = { hoeren: 'Hören', lesen: 'Lesen', schreiben: 'Schreiben', sprechen: 'Sprechen' }

interface Row {
  area: DesignArea
  done: number
  href: null | string
  label: string
  /** The part's name in the interface's language. */
  name: null | string
  /** Every task of the part, to choose from. */
  tasks: { detail: string; href: string; id: number; topic: ExamTopic; topicIdea?: null | string }[]
  total: number
}

/** One part's progress: the tasks done on at least one day of all of them; the row leads to the first, as the old page. */
function rowOf(area: DesignArea, label: string, name: null | string, tasks: readonly { id: number; timesDone: number; topic: ExamTopic }[], hrefOf: (id: number) => string, detailOf: (times: number) => string): Row {
  const [next] = tasks
  return {
    area, done: tasks.filter(({ timesDone }) => timesDone > 0).length, href: next ? hrefOf(next.id) : null, label, name,
    tasks: tasks.map(({ id, timesDone, topic }) => ({ detail: detailOf(timesDone), href: hrefOf(id), id, topic })),
    total: tasks.length,
  }
}

export function PractiseList({ letters, listening, mock, reading, sheets = [], study = null, tasks }: {
  letters: ListedWritingTask[]
  listening: ItemTaskOverview
  mock: null | number
  reading: ItemTaskOverview
  /** The open answer sheets of tests from outside (#256). */
  sheets?: OpenSheet[]
  /** What Schreiben has to learn from (#206): a link to Learning under Schreiben, where there is anything. */
  study?: null | WritingMaterial
  tasks: PractisedSpeakingTask[]
}) {
  const t = useTranslations('ExamArea.practise')
  const s = useTranslations('ExamStudy')
  const l = useTranslations('ExamLearning')
  const h = useTranslations('ExamHome.practise')
  const locale = useLocale()
  const [filter, setFilter] = useState<Filter>('all')
  const group = useId()
  const is = (area: Exclude<Filter, 'all'>) => filter === 'all' || filter === area

  const timesDone = (count: number) => (count > 0 ? t('timesDone', { count }) : t('notDone'))
  const { max } = levelAreaPoints.schreiben
  const letterDetail = ({ points, pointsBy, status }: ListedWritingTask) =>
    `${t(`writingStatus.${status}`)}${points === null ? '' : ` · ${t(pointsBy === 'person' ? 'writingPointsByPerson' : 'writingPoints', { max, points })}`}`
  const itemRows = (area: 'hoeren' | 'lesen', parts: readonly Exclude<ExamPart, 'schreiben'>[], overview: ItemTaskOverview, kind: 'listening' | 'reading') =>
    parts.map((part) =>
      rowOf(area, examParts[part].label, t(`parts.${part}`), overview.tasks.filter((task) => task.part === part), (id) => examPath('dtz-b1', 'practise', kind, id), timesDone),
    )
  const sections: { area: Exclude<Filter, 'all'>; open: { attempt: number; kind: string; part: ExamPart }[]; rows: Row[] }[] = [
    { area: 'lesen', open: reading.open.map((each) => ({ ...each, kind: 'reading' })), rows: itemRows('lesen', readingParts, reading, 'reading') },
    { area: 'hoeren', open: listening.open.map((each) => ({ ...each, kind: 'listening' })), rows: itemRows('hoeren', listeningParts, listening, 'listening') },
    {
      area: 'schreiben',
      open: [],
      rows: letters.length > 0
        ? [{
            area: 'schreiben', done: letters.filter(({ status }) => status === 'done').length,
            // The first is the one to go on with or to do next; a retired one that is done is not offered again.
            href: letters[0].isRetired && letters[0].status === 'done' ? null : examPath('dtz-b1', 'practise', 'writing', letters[0].id),
            label: examParts.schreiben.label, name: t('writingPart'), total: letters.length,
            tasks: letters.map((letter) => ({ detail: letterDetail(letter), topicIdea: letter.topicIdea, href: examPath('dtz-b1', 'practise', 'writing', letter.id), id: letter.id, topic: letter.topic })),
          }]
        : [],
    },
    {
      area: 'sprechen',
      open: [],
      rows: speakingParts.map((part) => rowOf('sprechen', examParts[part].label, t(`parts.${part}`), tasks.filter((task) => task.part === part), (id) => examPath('dtz-b1', 'practise', 'speaking', id), timesDone)),
    },
  ]

  return (
    <>
      <div aria-label={h('filterLabel')} className="ed-filter" role="radiogroup">
        {filters.map((value) => (
          <label key={value}>
            <input checked={filter === value} name={group} onChange={() => setFilter(value)} type="radio" value={value} />
            <span className="ed-chip" lang={value === 'all' ? undefined : 'de'}>{value === 'all' ? h('filterAll') : german[value]}</span>
          </label>
        ))}
      </div>

      {filter === 'all' ? (
        <Link className={buttonClass({ block: true, size: 'lg', variant: mock === null ? 'secondary' : 'primary' })} href={mock === null ? examPath('dtz-b1', 'mock') : examPath('dtz-b1', 'mock', mock)}>
          {t(mock === null ? 'mockLink' : 'mockGoOn')}
        </Link>
      ) : null}

      {[{ kind: 'reading', overview: reading, area: 'lesen' as const }, { kind: 'listening', overview: listening, area: 'hoeren' as const }]
        .filter(({ area, overview }) => is(area) && overview.again.length > 0)
        .map(({ area, kind, overview }) => (
          <section className="ed-stack" key={kind}>
            <h2 className="ds-t-section" id={`ed-again-${kind}`}>{t('againTitle')}</h2>
            <ul aria-labelledby={`ed-again-${kind}`} className="ds-list">
              {overview.again.map(({ id, items, part, topic }) => (
                <li className={`ds-list-item ${areaClass(area)}`} key={id}>
                  <Link className="ds-row" href={examPath('dtz-b1', 'practise', kind, id)}>
                    <AreaTile area={area} />
                    <span className="ds-row-text">
                      <span className="ds-row-title" lang="de">{examParts[part].label}: {examTopics[topic]}</span>
                      <span className="ds-row-description">{t('againItems', { count: items })}</span>
                    </span>
                    <span className="ds-row-trail"><ChevronRight aria-hidden="true" className="ds-icon ds-chevron" /></span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}

      {sections.filter(({ area }) => is(area)).map(({ area, open, rows }) => (
        <section aria-labelledby={`ed-${area}`} className="ed-stack" key={area}>
          <h2 className="ds-t-section" id={`ed-${area}`} lang="de">{german[area]}</h2>
          {open.length > 0 ? (
            <ul className="ds-list">
              {open.map(({ attempt, kind, part }) => (
                <li className={`ds-list-item ${areaClass(area)}`} key={attempt}>
                  <Link className="ds-row" href={examPath('dtz-b1', 'practise', kind, 'attempt', attempt)}>
                    <AreaTile area={area} />
                    <span className="ds-row-text"><span className="ds-row-title">{h('open')}: <span lang="de">{examParts[part].label}</span></span></span>
                    <span className="ds-row-trail"><ChevronRight aria-hidden="true" className="ds-icon ds-chevron" /></span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
          {rows.length > 0 ? (
            <ul className="ds-list">
              {rows.map((row) => (
                <li className={`ds-list-item ${areaClass(row.area)}`} key={row.label}>
                  {row.href ? (
                    <Link className="ds-row" href={row.href}>
                      <PartRow row={row} />
                      <span className="ds-row-trail"><ChevronRight aria-hidden="true" className="ds-icon ds-chevron" /></span>
                    </Link>
                  ) : (
                    <div className="ds-row"><PartRow row={row} /></div>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="ds-t-meta">{h('noTasks')}</p>
          )}
          {area === 'schreiben' && study && partsWithMaterial({ schreiben: study }).length > 0 ? (
            <ul className="ds-list">
              <li className={`ds-list-item ${areaClass(area)}`}>
                <Link className="ds-row" href={writingHref}>
                  <AreaTile area={area} />
                  <span className="ds-row-text">
                    <span className="ds-row-title">{l.rich('writingLink', { de: (words) => <span lang="de">{words}</span> })}</span>
                    {study.letters.total > 0 ? <span className="ds-row-description">{s('entryProgress', { studied: String(study.letters.studied), total: String(study.letters.total) })}</span> : null}
                  </span>
                  <span className="ds-row-trail"><ChevronRight aria-hidden="true" className="ds-icon ds-chevron" /></span>
                </Link>
              </li>
            </ul>
          ) : null}
          {rows.filter(({ tasks }) => tasks.length > 0).map((row) => (
            <details key={row.label}>
              <summary className="ed-quiet-link">
                <ChevronRight aria-hidden="true" className="ds-icon ed-disclosure" />
                <span className="ds-sr-only" lang="de">{row.label}: </span>
                <span>{t('allTasks', { count: row.tasks.length })}</span>
                {rows.length > 1 ? <span aria-hidden="true" lang="de"> · {row.label}</span> : null}
              </summary>
              <ul className="ds-list">
                {row.tasks.map(({ detail, href, id, topic, topicIdea }) => (
                  <li className="ds-list-item" key={id}>
                    <Link className="ds-row" href={href}>
                      <span className="ds-row-text">
                        <span className="ds-row-title" lang="de">{examTopics[topic]}</span>
                        <span className="ds-row-description">{detail}{topicIdea ? <> <TopicIdea source={topicIdea} /></> : null}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          ))}
          {area === 'hoeren' && listening.tasks.length > 0 ? <Link className={buttonClass({ block: true, variant: 'secondary' })} href={examPath('dtz-b1', 'practise', 'dictation')}>{h('dictation')}</Link> : null}
        </section>
      ))}

      {/* The answer sheet for tests from outside (#256): one entry below the areas it is for, not a filter of its own. */}
      {filter === 'all' || filter === 'lesen' || filter === 'hoeren' ? <AnswerSheetEntry open={sheets} /> : null}

      {filter === 'all' ? (
        <section aria-labelledby="ed-more" className="ed-stack">
          <h2 className="ds-t-section" id="ed-more">{h('officialTitle')}</h2>
          <Card className="ed-stack">
            <p>{t('officialIntro')}</p>
            <a className={buttonClass({ variant: 'secondary' })} href={OFFICIAL_PRACTICE} rel="noopener noreferrer" target="_blank">
              {t('officialLink')}<ExternalLink aria-hidden="true" className="ds-icon" />
              <span className="ds-sr-only"> ({t('opensInNewTab')})</span>
            </a>
            {/* Not a `Link`: only a page that is loaded by its own address may ask for the microphone (`recordingPages`). */}
            <a className={buttonClass({ variant: 'secondary' })} href={`/${locale}${examPath('dtz-b1', 'voice-samples')}`}>{t('voiceLink')}</a>
          </Card>
        </section>
      ) : null}
    </>
  )
}

function AnswerSheetEntry({ open }: { open: OpenSheet[] }) {
  const t = useTranslations('ExamSheets')
  const row = (href: string, title: string, description: React.ReactNode) => (
    <li className="ds-list-item" key={href}>
      <SheetLink className="ds-row" href={href}>
        <FileCheck2 aria-hidden="true" className="ds-icon" />
        <span className="ds-row-text">
          <span className="ds-row-title">{title}</span>
          <span className="ds-row-description">{description}</span>
        </span>
        <span className="ds-row-trail"><ChevronRight aria-hidden="true" className="ds-icon ds-chevron" /></span>
      </SheetLink>
    </li>
  )
  return (
    <section aria-labelledby="ed-sheets" className="ed-stack">
      <h2 className="ds-t-section" id="ed-sheets">{t('title')}</h2>
      <ul className="ds-list">
        {open.map(({ handedIn, id, letter, parts, test }) =>
          row(examPath('dtz-b1', 'practise', 'sheets', id), t(handedIn ? 'open.checkName' : 'open.goOnName', { name: test.name }), <span lang="de">{partsSummary(parts, letter)}</span>),
        )}
        {row(examPath('dtz-b1', 'practise', 'sheets'), t('cardLink'), t('cardText'))}
      </ul>
    </section>
  )
}

function PartRow({ row: { area, done, label, name, total } }: { row: Row }) {
  const h = useTranslations('ExamHome.practise')
  return (
    <>
      <AreaTile area={area} />
      <span className="ds-row-text">
        <span className="ds-row-title" lang="de">{label}</span>
        {name ? <span className="ds-row-description">{name}</span> : null}
        <span className="ds-row-description">{total > 0 ? h('partDone', { done, total }) : h('noTasks')}</span>
      </span>
    </>
  )
}
