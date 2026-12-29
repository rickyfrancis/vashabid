import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'

import { AppFrame } from '@/components/frame/app-frame'
import { PractiseSwitch } from '../learning/practise-switch'
import type { ItemTaskOverview } from '../item-tasks/service'
import type { Practised, PractisedSpeakingTask } from '../speaking/order'
import type { ListedWritingTask } from '../writing/types'
import type { WritingMaterial } from '../learning/parts'
import { PractiseList } from './practise-list'
import type { OpenSheet } from '../sheets/types'

/** Practise in the new design (#174): the areas and their parts as lists with progress, filtered by area. */
export function PractiseScreen({ letters, listening, mock = null, reading, settings, sheets, study, tasks }: {
  letters: ListedWritingTask[]
  listening: ItemTaskOverview
  /** The mock exam that is open (#151), to go on with. */
  mock?: null | number
  reading: ItemTaskOverview
  /** The settings sheet's button, where the page has one. */
  settings?: ReactNode
  /** The open answer sheets of tests from outside (#256). */
  sheets?: OpenSheet[]
  /** What Schreiben has to learn from (#206). */
  study?: null | WritingMaterial
  tasks: PractisedSpeakingTask[]
}) {
  const t = useTranslations('ExamArea.practise')
  return (
    <div className="ed-old-tokens">
      <AppFrame actions={settings} title={t('title')}>
        <PractiseSwitch current="practise" />
        <PractiseList letters={letters} listening={listening} mock={mock} reading={reading} sheets={sheets} study={study} tasks={tasks} />
      </AppFrame>
    </div>
  )
}

export type { Practised }
