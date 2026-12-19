'use client'

import { useTranslations } from 'next-intl'

import { SegmentedControl } from '@/components/ds'
import { supportModes, type SupportMode } from '@/features/i18n/support-mode'
import { useSupportMode } from '@/features/i18n/support-mode-provider'

/** The language of explanations (English, Bangla or both), as the old header's switch, in the account sheet. */
export function FrameSupportMode() {
  const t = useTranslations('SupportMode')
  const { setSupportMode, supportMode } = useSupportMode()

  return (
    <>
      <SegmentedControl
        label={t('label')}
        name="sheet-support-mode"
        onValueChange={(mode) => setSupportMode(mode as SupportMode)}
        options={supportModes.map((value) => ({ label: t(value), value }))}
        value={supportMode}
      />
      <p className="ds-t-meta">{t('description')}</p>
    </>
  )
}
