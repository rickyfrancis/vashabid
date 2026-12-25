import { examPageGate } from '@/features/exam-area/page-gate'
import { mockSpeaking } from '@/features/exam-area/page-lookups.server'
import { playerRoute } from '@/features/exam-area/player/route-layout'

/** Asks for Sprechen of the mock exam before its loading state begins: none answers 404 (#166). */
export default playerRoute(examPageGate('dtz-b1', 'mock', mockSpeaking))
