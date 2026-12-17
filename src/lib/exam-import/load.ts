import type { Payload } from 'payload'

import type { ExamBundle } from './bundle'

export async function loadExamBundle(payload: Payload, bundle: ExamBundle): Promise<never> {
  throw new Error(`Not yet: ${payload} ${bundle.directory}`)
}
export const formatExamImport = (result: unknown): string => String(result)
