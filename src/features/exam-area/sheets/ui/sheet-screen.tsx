'use client'

import { ChevronLeft } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'

import { Link } from '@/features/i18n/navigation'
import { examPath } from '@/features/exams/paths'
import { setSheetLook } from '../actions'
import { sheetLooks, type SheetLook } from '../looks'
import type { SheetView } from '../types'
import { AnsweringSheet } from './answering-sheet'
import { CheckingSheet } from './checking-sheet'
import { FinishedSheet } from './finished-sheet'

/** One answer sheet: answered, checked, or finished with its score (#256). */
export function SheetScreen({ view }: { view: SheetView }) {
  const t = useTranslations('ExamSheets.bar')
  const [look, setLook] = useState<SheetLook>(view.look)
  /** How often the check was not ended because the key had changed under it. */
  const [sentBack, setSentBack] = useState(0)

  function choose(next: SheetLook) {
    setLook(next)
    void setSheetLook(view.id, next)
  }

  return (
    <div className="as-screen">
      <div className="as-bar">
        <div className="as-bar-title">
          <Link className="as-back gap-1 font-semibold text-foreground underline underline-offset-4" href={examPath('dtz-b1', 'practise', 'sheets')}>
            <ChevronLeft aria-hidden="true" size={18} />
            {t('back')}
          </Link>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{view.test.name}</h1>
        </div>
        <fieldset className="as-seg">
          <legend className="pb-1 text-sm text-muted">{t('look')}</legend>
          <div className="text-foreground">
            {sheetLooks.map((each) => (
              <button aria-pressed={look === each} key={each} onClick={() => choose(each)} type="button">{t(each)}</button>
            ))}
          </div>
        </fieldset>
      </div>
      {view.state === 'answering' ? <AnsweringSheet look={look} view={view} /> : null}
      {/* Afresh whenever the key is another: the page keeps nothing of what it showed. */}
      {view.state === 'checking' ? (
        <CheckingSheet hasKeyChanged={sentBack > 0} key={`${sentBack} ${JSON.stringify(view.key)}`} look={look} onKeyChanged={() => setSentBack((count) => count + 1)} view={view} />
      ) : null}
      {view.state === 'finished' ? <FinishedSheet look={look} view={view} /> : null}
    </div>
  )
}
