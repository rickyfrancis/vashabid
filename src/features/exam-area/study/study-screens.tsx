import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import { Badge, ListGroup, ListRow } from '@/components/ds'
import { AppFrame } from '@/components/frame/app-frame'
import { examTopics } from '@/features/exam/parts'
import type { FurtherStrategyPage, StrategyPage, StudyLetterSummary, StudyLetterView } from '@/features/exam/study-types'
import { LetterReader } from './letter-reader'
import { ReadLetterButton, StudyAudio } from './study-audio'
import { learningHref, letterHref, strategyHref, studyProgress, writingHref } from './progress'
import { StrategyReader, StrategyTitle } from './strategy-reader'
import { TopicIdea } from './topic-idea'

/** The pages of the study section sit in the frame like the rest of the exam area, in the exam's tokens. */
function Frame({ back, children, title }: { back: { href: string; label: ReactNode }; children: ReactNode; title: ReactNode }) {
  return (
    <div className="ed-old-tokens">
      <AppFrame back={back} title={title}>{children}</AppFrame>
    </div>
  )
}

/** Learning → Schreiben (#206): the strategy page first, the further pages of the part (#282) under it, then the study letters in order with what has been studied. */
export function StudyListScreen({ further, letters, strategy, studied }: { further: FurtherStrategyPage[]; letters: StudyLetterSummary[]; strategy: null | StrategyPage; studied: string[] }) {
  const t = useTranslations('ExamStudy')
  const l = useTranslations('ExamLearning')
  const progress = studyProgress(letters, studied)
  return (
    <Frame back={{ href: learningHref, label: l('title') }} title={<span lang="de">Schreiben</span>}>
      <p className="ds-t-meta">{t('intro')}</p>
      {strategy || further.length > 0 ? (
        <ListGroup>
          {strategy ? <ListRow description={t('strategyHint')} href={strategyHref} title={t('strategyLink')} /> : null}
          {further.map(({ language, page, title }) => (
            <ListRow href={`${strategyHref}/${page}`} key={page} title={<span lang={language}>{title}</span>} />
          ))}
        </ListGroup>
      ) : null}
      <h2 className="ds-t-section" id="letters">{l('letters')}</h2>
      {letters.length > 0 ? <p className="ds-t-meta">{t('entryProgress', { studied: String(progress.studied), total: String(progress.total) })}</p> : null}
      {letters.length > 0 ? (
        <ListGroup>
          {letters.map(({ key, register, title, topic, topicIdea }) => (
            <ListRow
              description={<><span lang="de">{examTopics[topic]}</span> · {t(`registers.${register}`)} <TopicIdea source={topicIdea} /></>}
              href={letterHref(key)}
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
  return (
    <Frame back={{ href: writingHref, label: <span lang="de">Schreiben</span> }} title={<StrategyTitle pages={pages} />}>
      <StrategyReader pages={pages} />
    </Frame>
  )
}

/** One study letter. */
export function StudyLetterScreen({ account, letters, studied, view }: { account: number | string; letters: StudyLetterSummary[]; studied: boolean; view: StudyLetterView }) {
  const l = useTranslations('ExamLearning')
  return (
    <Frame back={{ href: `${writingHref}#letters`, label: l('letters') }} title={view.letter.title}>
      {view.letter.topicIdea ? <p><TopicIdea source={view.letter.topicIdea} /></p> : null}
      <StudyAudio letter={view.letter}>
        <LetterReader account={account} letters={letters} studied={studied} tools={<ReadLetterButton />} view={view} />
      </StudyAudio>
    </Frame>
  )
}
