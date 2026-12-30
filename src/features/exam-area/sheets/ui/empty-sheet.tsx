'use client'

import { Printer } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { flushSync } from 'react-dom'

import { Button } from '@/components/ui'
import { sheetParts, type SheetPart, type SheetQuestion } from '../table'
import type { SheetHeader } from '../types'
import { PrintedPaper } from './paper'
import { PrintCopy } from './print-copy'
import { QuestionRow } from './question-row'
import { useIsReady } from './use-is-ready'

const emptyRow = (question: SheetQuestion) => <QuestionRow box={() => ({ disabled: true, state: 'empty' })} onTap={() => {}} question={question} />

/**
 * A sheet with nothing crossed, to print and fill with a pen (#261): the parts that are ticked, or all of them, and the
 * head as it is filled in here. It has no number and no day, which are written by hand.
 */
export function EmptySheet({ head, parts }: { head: SheetHeader; parts: readonly SheetPart[] }) {
  const t = useTranslations('ExamSheets.print')
  const [isAsked, setIsAsked] = useState(false)
  const isReady = useIsReady()

  function print() {
    // There before the browser takes its picture of the page.
    flushSync(() => setIsAsked(true))
    window.print()
  }

  return (
    <>
      <Button className="w-full transition-colors" disabled={!isReady} onClick={print} variant="ghost">
        <Printer aria-hidden="true" size={18} />
        {t('empty')}
      </Button>
      {isAsked ? (
        <PrintCopy>
          <PrintedPaper header={{ ...head, day: '' }} look="teal" number="       " parts={parts.length > 0 ? parts : sheetParts} row={emptyRow} signedAt={null} />
        </PrintCopy>
      ) : null}
    </>
  )
}
