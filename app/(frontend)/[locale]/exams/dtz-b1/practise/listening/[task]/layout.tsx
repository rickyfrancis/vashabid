import { examPageGate } from '@/features/exam-area/page-gate'
import { listeningToBegin } from '@/features/exam-area/page-lookups.server'

/** Asks for the page before its loading state begins: a missing one answers 404 (#166). */
export default examPageGate('dtz-b1', 'task', listeningToBegin)
