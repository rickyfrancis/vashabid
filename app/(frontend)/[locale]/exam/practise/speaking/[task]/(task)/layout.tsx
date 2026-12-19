import { examPageGate } from '@/features/exam-area/page-gate'
import { speakingTask } from '@/features/exam-area/page-lookups.server'

/** Asks for the task before its loading state begins: a missing one answers 404 (#166). Its recording page has none. */
export default examPageGate('task', speakingTask)
