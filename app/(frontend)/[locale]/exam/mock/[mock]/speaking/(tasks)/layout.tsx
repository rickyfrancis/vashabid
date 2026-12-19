import { examPageGate } from '@/features/exam-area/page-gate'
import { mockSpeaking } from '@/features/exam-area/page-lookups.server'

/** Asks for Sprechen of the mock exam before its loading state begins: none answers 404 (#166). */
export default examPageGate('mock', mockSpeaking)
