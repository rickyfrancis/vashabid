'use client'

import { useTranslations } from 'next-intl'
import { useId } from 'react'

import { SegmentedControl } from '@/components/ds'

export const studyModes = ['read', 'variants', 'assemble', 'write'] as const
export type StudyMode = (typeof studyModes)[number]

/** Read, Variants, Assemble, Write (#196). The mode is not kept: a letter always opens in Read. */
export function ModeSwitch({ mode, onChange }: { mode: StudyMode; onChange: (mode: StudyMode) => void }) {
  const t = useTranslations('ExamStudy')
  const name = useId()
  return (
    <SegmentedControl
      className="study-mode-control"
      label={t('modesLabel')}
      name={`${name}-mode`}
      onValueChange={(value) => onChange(value as StudyMode)}
      options={studyModes.map((value) => ({ label: t(`modes.${value}`), value }))}
      value={mode}
    />
  )
}
