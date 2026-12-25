import { examPageGateOf } from '@/features/exam-area/page-gate'
import { mockRecordTask } from '@/features/exam-area/page-lookups.server'
import { playerRoute } from '@/features/exam-area/player/route-layout'

/** Asks for the task before its loading state begins: a missing one answers 404 (#166). */
export default playerRoute(examPageGateOf('dtz-b1', (session, { mock, task }: { mock: string; task: string }) => mockRecordTask(session, mock, task)))
