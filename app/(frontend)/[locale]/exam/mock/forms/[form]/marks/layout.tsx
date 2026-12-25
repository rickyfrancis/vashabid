import { examPageGate } from '@/features/exam-area/page-gate'
import { mockSheet } from '@/features/exam-area/page-lookups.server'

/** Asks for the form's answer sheet before its loading state begins: a missing one answers 404 (#166). */
export default examPageGate('dtz-b1', 'form', mockSheet)
