import { examPageGate } from '@/features/exam-area/page-gate'
import { sheetView } from '@/features/exam-area/page-lookups.server'
import { playerRoute } from '@/features/exam-area/player/route-layout'

/** Asks for the sheet before its loading state begins: a missing one, or another's, answers 404 (#166). */
export default playerRoute(examPageGate('dtz-b1', 'sheet', sheetView))
