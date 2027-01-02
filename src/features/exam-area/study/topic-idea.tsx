import { useTranslations } from 'next-intl'

import { Badge } from '@/components/ds/small'

/** Where the idea for a topic came from (#282), as the bundle names it. Nothing where it names none. */
export function TopicIdea({ source }: { source?: null | string }) {
  const t = useTranslations('ExamStudy')
  return source ? <Badge className="study-idea">{t('topicIdea', { source })}</Badge> : null
}
