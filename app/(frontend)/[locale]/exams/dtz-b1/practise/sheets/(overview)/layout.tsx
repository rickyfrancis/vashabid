import { examGate } from '@/features/exam-area/page-gate'

/** Only an account with the DTZ gets past it, before the loading state (#256). */
export default examGate('dtz-b1')
