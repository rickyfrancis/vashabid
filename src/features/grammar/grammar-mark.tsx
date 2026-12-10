import { CircleCheck, CircleDashed, Sparkles } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { Badge, type BadgeTone } from '@/components/ui'
import type { GrammarTopicMark } from '@/features/learning/grammar-path'

const looks: Record<GrammarTopicMark, { icon: typeof CircleCheck; tone: BadgeTone }> = {
  done: { icon: CircleCheck, tone: 'success' },
  'not-yet': { icon: CircleDashed, tone: 'neutral' },
  ready: { icon: Sparkles, tone: 'accent' },
}

const labels = { done: 'markDone', 'not-yet': 'markNotYet', ready: 'markReady' } as const

/** A topic's mark on the grammar path: words and an icon, never colour alone. */
export function GrammarMark({ className, mark }: { className?: string; mark: GrammarTopicMark }) {
  const t = useTranslations('GrammarPath')
  const { icon: Icon, tone } = looks[mark]

  return (
    <Badge className={`gap-1.5 ${className ?? ''}`} data-mark={mark} data-testid="grammar-mark" tone={tone}>
      <Icon aria-hidden="true" size={13} />
      <span className="sr-only">{t('markLabel')}: </span>
      {t(labels[mark])}
    </Badge>
  )
}
