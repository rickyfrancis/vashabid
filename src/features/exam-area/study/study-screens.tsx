import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import { Badge, ListGroup, ListRow } from '@/components/ds'
import { AppFrame } from '@/components/frame/app-frame'
import { examTopics } from '@/features/exam/parts'
import type { StrategyPage, StudyLetterSummary, StudyLetterView } from '@/features/exam/study-types'
import { LetterReader } from './letter-reader'
import { ReadLetterButton, StudyAudio } from './study-audio'
import { studyHref } from './progress'
import { StrategyReader, StrategyTitle } from './strategy-reader'

/** The pages of the study section sit in the frame like the rest of the exam area, in the exam's tokens. */
function Frame({ back, children, title }: { back: { href: string; label: string }; children: ReactNode; title: ReactNode }) {
  return (
    <div className="ed-old-tokens">
      <AppFrame back={back} title={title}>{children}</AppFrame>
    </div>
  )
}

/** The list: the strategy page first, then the study letters in order with what has been studied. */
export function StudyListScreen({ letters, strategy, studied }: { letters: StudyLetterSummary[]; strategy: null | StrategyPage; studied: string[] }) {
  const t = useTranslations('ExamStudy')
  const p = useTranslations('ExamArea.practise')
  return (
    <Frame back={{ href: '/exam/practise', label: p('title') }} title={t('title')}>
      <p className="ds-t-meta">{t('intro')}</p>
      {strategy ? (
        <ListGroup>
          <ListRow description={t('strategyHint')} href={`${studyHref}/how`} title={t('strategyLink')} />
        </ListGroup>
      ) : null}
      {letters.length > 0 ? (
        <ListGroup>
          {letters.map(({ key, register, title, topic }) => (
            <ListRow
              description={<><span lang="de">{examTopics[topic]}</span> · {t(`registers.${register}`)}</>}
              href={`${studyHref}/${key}`}
              key={key}
              title={<span lang="de">{title}</span>}
              trailing={studied.includes(key) ? <Badge tone="success">{t('studied')}</Badge> : <Badge>{t('notStudied')}</Badge>}
            />
          ))}
        </ListGroup>
      ) : (
        <p className="ds-t-meta">{t('none')}</p>
      )}
    </Frame>
  )
}

/** The strategy page of Schreiben: the English text and, where there is one, the German beside it to choose. */
export function StrategyScreen({ pages }: { pages: StrategyPage[] }) {
  const t = useTranslations('ExamStudy')
  return (
    <Frame back={{ href: studyHref, label: t('backToList') }} title={<StrategyTitle pages={pages} />}>
      <StrategyReader pages={pages} />
    </Frame>
  )
}

/** One study letter. */
export function StudyLetterScreen({ account, letters, studied, view }: { account: number | string; letters: StudyLetterSummary[]; studied: boolean; view: StudyLetterView }) {
  const t = useTranslations('ExamStudy')
  return (
    <Frame back={{ href: studyHref, label: t('backToList') }} title={view.letter.title}>
      <StudyAudio letter={view.letter}>
        <LetterReader account={account} letters={letters} studied={studied} tools={<ReadLetterButton />} view={view} />
      </StudyAudio>
    </Frame>
  )
}
