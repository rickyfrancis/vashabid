import { examPageGate } from '@/features/exam-area/page-gate'
import { readingAttempt } from '@/features/exam-area/page-lookups.server'

/** Asks for the page before its loading state begins: a missing one answers 404 (#166). */
export default examPageGate('attempt', readingAttempt)
