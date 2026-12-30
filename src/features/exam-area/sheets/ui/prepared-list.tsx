'use client'

import { useTranslations } from 'next-intl'
import { useId, useState } from 'react'

import { Button, Card } from '@/components/ui'
import { partsSummary } from '../parts-summary'
import type { PreparedOffer, SheetStartPage } from '../types'
import { useBeginSheet } from './use-begin-sheet'
import { useIsReady } from './use-is-ready'

/** As many as the start page shows before it is asked for all: a new sheet stays near the top of a phone. */
const FIRST = 3

/** The tests an admin prepared (#261): one tap begins a sheet of one, with the head as it was typed last. */
export function PreparedList({ details, tests }: { details: SheetStartPage['details']; tests: PreparedOffer[] }) {
  const t = useTranslations('ExamSheets.prepared')
  const titleId = useId()
  const isReady = useIsReady()
  const [all, setAll] = useState(false)
  const shown = all ? tests : tests.slice(0, FIRST)
  return (
    <section aria-labelledby={titleId} className="space-y-3">
      <h2 className="font-display text-2xl font-semibold text-foreground" id={titleId}>{t('title')}</h2>
      <ul className="space-y-3">
        {shown.map((each) => <PreparedRow details={details} key={each.test.id} prepared={each} />)}
      </ul>
      {shown.length < tests.length ? (
        <Button className="transition-colors" disabled={!isReady} onClick={() => setAll(true)} variant="secondary">{t('all', { count: tests.length })}</Button>
      ) : null}
    </section>
  )
}

function PreparedRow({ details, prepared: { parts, test } }: { details: SheetStartPage['details']; prepared: PreparedOffer }) {
  const t = useTranslations('ExamSheets.prepared')
  const form = useTranslations('ExamSheets.form')
  const { begin, isStarting, result } = useBeginSheet()
  const isReady = useIsReady()
  return (
    <li>
      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <p className="min-w-0">
          <span className="block break-words text-lg font-semibold text-foreground">{test.name}</span>
          <span className="block text-sm text-muted" lang="de">{partsSummary(parts)}</span>
        </p>
        <Button aria-label={t('beginName', { name: test.name })} className="transition-colors" disabled={!isReady || isStarting} onClick={() => begin({ ...details, parts, test: test.id })} size="lg">
          {isStarting ? form('starting') : t('begin')}
        </Button>
        {result && result.kind !== 'video' ? (
          <p className="w-full text-sm font-semibold text-error dark:text-accent-300" role="alert">{form(result.kind === 'gone' ? 'gone' : 'failed')}</p>
        ) : null}
      </Card>
    </li>
  )
}
