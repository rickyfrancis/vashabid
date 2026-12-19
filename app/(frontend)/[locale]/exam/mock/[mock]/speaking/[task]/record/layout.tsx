import { examPageGateOf } from '@/features/exam-area/page-gate'
import { mockRecordTask } from '@/features/exam-area/page-lookups.server'

/** Asks for the task before its loading state begins: a missing one answers 404 (#166). */
export default examPageGateOf((session, { mock, task }: { mock: string; task: string }) => mockRecordTask(session, mock, task))
