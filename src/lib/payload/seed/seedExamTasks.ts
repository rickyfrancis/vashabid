import path from 'node:path'

import type { Payload } from 'payload'

import { readExamBundle } from '../../exam-import/bundle'
import { loadExamBundle } from '../../exam-import/load'

export interface ExamTasksSummary {
  created: number
  /** The database holds exam tasks of a real exam bundle. */
  skipped: boolean
  untouched: number
}

/**
 * The small invented example of an exam bundle, through the exam import. Not
 * where a real bundle was imported: that import has retired the example, and
 * a seed on every deploy must not bring it back among the real tasks.
 */
export async function seedExamTasks(payload: Payload): Promise<ExamTasksSummary> {
  const bundle = readExamBundle(path.resolve(import.meta.dirname, '../../exam-import/example'))
  const { totalDocs } = await payload.count({
    collection: 'exam-tasks',
    overrideAccess: true,
    where: { and: [{ importKey: { exists: true } }, { importKey: { not_in: bundle.tasks.map(({ key }) => key) } }] },
  })
  if (totalDocs > 0) return { created: 0, skipped: true, untouched: 0 }

  const { collections } = await loadExamBundle(payload, bundle, { archiveMissing: false })
  const sum = (what: 'created' | 'untouched') => collections.reduce((total, { counts }) => total + counts[what], 0)
  return { created: sum('created'), skipped: false, untouched: sum('untouched') }
}
