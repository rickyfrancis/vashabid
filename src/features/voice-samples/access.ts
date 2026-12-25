import { hasExam } from '@/features/account-features/features'
import type { SessionUser } from '@/features/auth/types'

/** Whether an account may record voice samples: an admin grants it the DTZ (#213). */
export const mayRecordVoiceSamples = (user: SessionUser): boolean => hasExam(user, 'dtz-b1')
