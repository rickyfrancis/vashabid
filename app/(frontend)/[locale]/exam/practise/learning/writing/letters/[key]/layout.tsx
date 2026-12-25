import { examPageGate } from '@/features/exam-area/page-gate'
import { studySource } from '@/features/exam-area/study/study.server'

/** Asks for the letter before the page begins: a missing one answers 404 (#166). */
export default examPageGate('dtz-b1', 'key', (_session, key) => studySource().letterView(key))
