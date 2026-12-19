import { examPageGate } from '@/features/exam-area/page-gate'
import { recordTask } from '@/features/exam-area/page-lookups.server'

/** Asks for the task before its loading state begins: a missing one answers 404 (#166). */
export default examPageGate('task', recordTask)
