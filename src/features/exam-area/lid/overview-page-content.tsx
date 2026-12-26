import { ChevronRight } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'

import { Card } from '@/components/ui'
import { lidTopicKeys, lidTopics } from '@/features/exam/lid'
import type { DesignPreferences } from '@/features/design/preferences'
import { StartPageChoice, type StartPageChoiceProps } from '@/features/exams/start-page-choice'
import { BackToToday } from '../back-to-today'
import { SITE_TIME_ZONE } from '../days'
import { SettingsScope } from '../design/settings-context'
import { ExamPageFrame } from '../exam-page-frame'
import { OriginLink } from '../origin-link'
import { HashFocus } from './hash-focus'
import { BeginTestForm, LidSettingsForm } from './overview-forms'
import type { LidOverview } from './service'
import { LidSettingsSheet, OpenLidSettings } from './settings-sheet'
import { examPath } from '@/features/exams/paths'

/**
 * The tab "Leben in Deutschland" (#152): how far the learner is, the question cards, a quiz for each topic, a test as the
 * real one, and its date and the learner's federal state: in the new design (`sheet`) in the exam's settings sheet (#216),
 * on the older page below, each with the start page.
 */
export function LidOverviewContent({ locale, overview, sheet, startPage, takesDtz }: {
  locale: string
  overview: LidOverview
  sheet: null | { preferences: DesignPreferences }
  startPage: Omit<StartPageChoiceProps, 'look'>
  takesDtz: boolean
}) {
  const t = useTranslations('ExamLid')
  const format = useFormatter()
  const { known, openTest, questions, settings, tests, topics } = overview
  const hasQuestions = questions > 0

  const page = (
    <ExamPageFrame intro={t('intro')} lang="de" title={t('title')}>
      {sheet ? <LidSettingsSheet date={settings.date} preferences={sheet.preferences} startPage={startPage} state={settings.state} takesDtz={takesDtz} /> : null}
      {takesDtz ? <BackToToday /> : null}
      <HashFocus ids={['quiz', 'test']} />

      {hasQuestions ? (
        <>
          <section aria-labelledby="lid-readiness" className="space-y-2">
            <h2 className="font-display text-2xl font-semibold text-foreground" id="lid-readiness">{t('readinessTitle')}</h2>
            <p className="font-semibold text-foreground">{t('readiness', { known, total: questions })}</p>
            <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-surface-sunken">
              <div className="h-full rounded-full bg-brand-700 dark:bg-brand-300" style={{ width: `${Math.round((known / questions) * 100)}%` }} />
            </div>
            <p className="text-sm text-muted">{t('readinessHint')}</p>
            <h3 className="pt-2 font-semibold text-foreground">{t('lastTests')}</h3>
            {tests.length === 0 ? (
              <p className="text-muted">{t('noTests')}</p>
            ) : (
              <ul className="space-y-1">
                {tests.map(({ finishedAt, id, score }) => (
                  <li key={id}>
                    <OriginLink className="underline underline-offset-4" href={examPath('lid', 'test', id)}>
                      {format.dateTime(new Date(finishedAt), { day: 'numeric', month: 'short', timeZone: SITE_TIME_ZONE })}: {t('testScore', { right: score.right, total: score.total })}
                    </OriginLink>
                    {' · '}
                    {t(score.passed ? 'passed' : 'notPassed')}
                    {score.naturalisation ? ` · ${t('naturalisation')}` : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="lid-learn" className="space-y-3">
            <h2 className="font-display text-2xl font-semibold text-foreground" id="lid-learn">{t('learnTitle')}</h2>
            <OriginLink className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-border bg-surface-raised px-4 py-3" href={examPath('lid', 'cards')}>
              <span>
                <span className="block font-semibold text-foreground underline underline-offset-4">{t('cardsLink')}</span>
                <span className="block text-sm text-muted">{t('cardsHint')}</span>
              </span>
              <ChevronRight aria-hidden="true" className="shrink-0 text-muted" size={18} />
            </OriginLink>
            <h3 className="scroll-mt-20 pt-2 font-semibold text-foreground" id="quiz" tabIndex={-1}>{t('quizTitle')}</h3>
            <p className="text-sm text-muted">{t('quizHint')}</p>
            <Card className="px-4">
              <ul className="divide-y divide-border">
                {lidTopicKeys.flatMap((topic) =>
                  topics[topic] ? (
                    <li key={topic}>
                      <OriginLink className="flex min-h-12 items-center justify-between gap-3 py-3" href={examPath('lid', 'quiz', topic)}>
                        <span className="font-semibold text-foreground underline underline-offset-4" lang="de">{lidTopics[topic]}</span>
                        <ChevronRight aria-hidden="true" className="shrink-0 text-muted" size={18} />
                      </OriginLink>
                    </li>
                  ) : [],
                )}
              </ul>
            </Card>
            {settings.state === null ? <p className="text-sm text-muted">{t(sheet ? 'stateTopicNeedsStateSheet' : 'stateTopicNeedsState')}</p> : null}
          </section>

          <section aria-labelledby="lid-test" className="scroll-mt-20 space-y-2" id="test" tabIndex={-1}>
            <h2 className="font-display text-2xl font-semibold text-foreground" id="lid-test">{t('testTitle')}</h2>
            <p className="leading-7 text-muted">{t('testHint')}</p>
            <BeginTestForm isOpen={openTest !== null} locale={locale} />
          </section>
        </>
      ) : (
        // The tabs "Quiz" and "Test" lead here all the same.
        <>
          <section aria-labelledby="lid-quiz-none" className="scroll-mt-20 space-y-2" id="quiz" tabIndex={-1}>
            <h2 className="font-display text-2xl font-semibold text-foreground" id="lid-quiz-none">{t('quizTitle')}</h2>
            <p className="leading-7 text-muted">{t('noCatalogue')}</p>
          </section>
          <section aria-labelledby="lid-test-none" className="scroll-mt-20 space-y-2" id="test" tabIndex={-1}>
            <h2 className="font-display text-2xl font-semibold text-foreground" id="lid-test-none">{t('testTitle')}</h2>
            <p className="leading-7 text-muted">{t('noQuestions')}</p>
          </section>
        </>
      )}

      {sheet ? (
        <OpenLidSettings />
      ) : (
        <>
          <LidSettingsForm date={settings.date} state={settings.state} takesDtz={takesDtz} />
          <div className="rounded-2xl border border-border bg-surface-raised px-4 py-4">
            <StartPageChoice {...startPage} look="ui" />
          </div>
        </>
      )}
    </ExamPageFrame>
  )
  // One state for the two buttons of the sheet.
  return sheet ? <SettingsScope>{page}</SettingsScope> : page
}
