import { hasFeature } from '@/features/account-features/features'
import type { SessionUser } from '@/features/auth/types'

/** Whether an account may record voice samples: an admin switches the exam feature on for it (#130). */
export const mayRecordVoiceSamples = (user: SessionUser): boolean => hasFeature(user, 'exam')
