import { examPageGate } from '@/features/exam-area/page-gate'
import { mockView } from '@/features/exam-area/page-lookups.server'

/** Asks for the mock exam before its loading state begins: a missing one answers 404 (#166). */
export default examPageGate('mock', mockView)
