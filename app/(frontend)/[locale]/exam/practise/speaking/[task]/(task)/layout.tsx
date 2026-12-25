import { examPageGate } from '@/features/exam-area/page-gate'
import { speakingTask } from '@/features/exam-area/page-lookups.server'
import { playerRoute } from '@/features/exam-area/player/route-layout'

/** Asks for the task before its loading state begins: a missing one answers 404 (#166). Its recording page has none. */
export default playerRoute(examPageGate('dtz-b1', 'task', speakingTask))
