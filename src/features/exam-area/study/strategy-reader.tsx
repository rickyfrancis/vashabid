'use client'

import { useTranslations } from 'next-intl'
import { useId } from 'react'

import { SegmentedControl } from '@/components/ds'
import type { StrategyPage } from '@/features/exam/study-types'
import { StrategyMarkdown } from './strategy-markdown'
import { studyLanguage, type StudyLanguage } from './view'

/**
 * The strategy page's text: English, or simple German where there is a German page and the reader chooses it. Both
 * stand in the page and the style sheet shows one (`html[data-study-language]`), so nothing jumps.
 */
export function StrategyReader({ pages }: { pages: StrategyPage[] }) {
  const t = useTranslations('ExamStudy')
  const name = useId()
  const chosen = studyLanguage.useChoice()
  return (
    <>
      {pages.length > 1 ? (
        <SegmentedControl
          className="study-language"
          label={t('strategyLanguage')}
          name={name}
          onValueChange={(value) => studyLanguage.choose(value as StudyLanguage)}
          options={[{ label: <span lang="en">English</span>, value: 'en' }, { label: <span lang="de">Deutsch</span>, value: 'de' }]}
          value={chosen}
        />
      ) : null}
      {pages.map((page) => (
        <div data-study-text={pages.length > 1 ? page.language : 'only'} key={page.language} lang={page.language}>
          <StrategyMarkdown body={page.body} language={page.language} title={page.title} />
        </div>
      ))}
    </>
  )
}

/** The page's h1: each page's own title in its own language; the style sheet shows the chosen one. */
export function StrategyTitle({ pages }: { pages: StrategyPage[] }) {
  return pages.map((page) => (
    <span data-study-text={pages.length > 1 ? page.language : 'only'} key={page.language} lang={page.language}>{page.title}</span>
  ))
}
