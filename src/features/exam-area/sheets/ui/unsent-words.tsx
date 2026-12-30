'use client'

import { useTranslations } from 'next-intl'
import { useMemo } from 'react'

import { KEPT_DAYS } from '../../writing/letter-backup'
import { NotHandedIn } from '../../writing/letter-texts'
import type { LetterView } from '../../writing/types'

/**
 * What was typed for a sheet's letter in this browser and never reached the sheet, as after the clock ran out or another
 * device handed in (#260): to be read and copied, beside the letter that is on the sheet.
 */
export function UnsentWords({ account, letter }: { account: number; letter: LetterView }) {
  const t = useTranslations('ExamSheets.notSent')
  // All letters of sheets have the task 0: the letter's own number tells them apart.
  const view = useMemo(() => ({ earlier: [], first: letter, second: null, task: { id: 0 } }), [letter])
  return <NotHandedIn account={account} arrives={false} view={view} words={{ here: t('here'), intro: t('intro', { days: KEPT_DAYS }) }} />
}
