import { useTranslations } from 'next-intl'

import type { WritingView } from './types'

/** The task as it lies on the table in the exam, in German as there. */
export function TaskSheet({ task }: { task: WritingView['task'] }) {
  const t = useTranslations('ExamWriting')
  return (
    <section aria-label={t('sheet')} className="rounded-2xl border-2 border-border-strong bg-surface-raised p-4" lang="de">
      <p className="text-lg leading-8">{task.situation}</p>
      <ul className="mt-2 list-disc space-y-1 pl-6 text-lg leading-8">
        {task.points.map((point) => <li key={point}>{point}</li>)}
      </ul>
    </section>
  )
}
