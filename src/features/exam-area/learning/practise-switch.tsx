import { useTranslations } from 'next-intl'

import { buttonStyles } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import { learningHref } from '../study/progress'
import { examPath } from '@/features/exams/paths'

/**
 * The switch at the top of Practise (#206): two pages, so two links, and a link or the back button reaches either.
 * `older` is the look of the page before the redesign.
 */
export function PractiseSwitch({ current, older = false }: { current: 'learning' | 'practise'; older?: boolean }) {
  const t = useTranslations('ExamLearning')
  const p = useTranslations('ExamArea.practise')
  const sides = [
    { href: examPath('dtz-b1', 'practise'), label: p('title'), value: 'practise' },
    { href: learningHref, label: t('title'), value: 'learning' },
  ]
  return (
    <nav aria-label={t('switchLabel')} className={older ? 'grid grid-cols-2 gap-2' : 'ds-seg ds-seg-links'}>
      {sides.map(({ href, label, value }) => (
        <Link
          aria-current={value === current ? 'page' : undefined}
          className={older ? buttonStyles({ variant: value === current ? 'primary' : 'secondary' }) : undefined}
          href={href}
          key={value}
        >
          {older ? label : <span>{label}</span>}
        </Link>
      ))}
    </nav>
  )
}
