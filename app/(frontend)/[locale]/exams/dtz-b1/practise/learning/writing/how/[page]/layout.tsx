import { examPageGate } from '@/features/exam-area/page-gate'
import { studySource } from '@/features/exam-area/study/study.server'

/** Asks for the page before it begins: a missing one answers 404 (#166). */
export default examPageGate('dtz-b1', 'page', async (_session, name) => (await studySource().furtherPages('schreiben', 'en')).find(({ page }) => page === name))
