import { ChevronRight } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import { ListGroup, ListRow } from '@/components/ds'
import { AppFrame } from '@/components/frame/app-frame'
import { Card } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import { ExamPageFrame } from '../exam-page-frame'
import { partsWithMaterial, type LearningMaterial, type WritingMaterial } from './parts'
import { PractiseSwitch } from './practise-switch'

/** What a part's row says is in it. */
function Contents({ letters, strategy }: WritingMaterial) {
  const t = useTranslations('ExamLearning')
  const s = useTranslations('ExamStudy')
  return (
    <>
      {letters.total > 0 ? <span className="block">{t('lettersProgress', { studied: String(letters.studied), total: String(letters.total) })}</span> : null}
      {strategy ? <span className="block">{s('strategyLink')}</span> : null}
    </>
  )
}

/** The Learning tab of Practise (#206): the parts with learning material. */
export function LearningScreen({ material, settings }: {
  material: LearningMaterial
  /** The settings sheet's button, where the page has one. */
  settings?: ReactNode
}) {
  const t = useTranslations('ExamLearning')
  const parts = partsWithMaterial(material)
  return (
    <div className="ed-old-tokens">
      <AppFrame actions={settings} title={t('title')}>
        <PractiseSwitch current="learning" />
        {parts.length > 0 ? (
          <ListGroup>
            {parts.map(({ href, label, ...inside }) => (
              <ListRow description={<Contents {...inside} />} href={href} key={href} title={<span lang="de">{label}</span>} />
            ))}
          </ListGroup>
        ) : (
          <p className="ds-t-meta">{t('none')}</p>
        )}
      </AppFrame>
    </div>
  )
}

/** The same in the older look. */
export function LearningPageContent({ material }: { material: LearningMaterial }) {
  const t = useTranslations('ExamLearning')
  const parts = partsWithMaterial(material)
  return (
    <ExamPageFrame title={t('title')}>
      <PractiseSwitch current="learning" older />
      {parts.map(({ href, label, ...inside }) => (
        <Card className="p-4" key={href}>
          <Link className="flex min-h-12 items-center justify-between gap-3" href={href}>
            <span>
              <span className="block text-lg font-semibold text-foreground underline underline-offset-4" lang="de">{label}</span>
              <span className="block text-sm text-muted"><Contents {...inside} /></span>
            </span>
            <ChevronRight aria-hidden="true" className="shrink-0 text-muted" size={20} />
          </Link>
        </Card>
      ))}
      {parts.length === 0 ? <p className="text-muted">{t('none')}</p> : null}
    </ExamPageFrame>
  )
}
