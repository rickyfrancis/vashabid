import type { SessionUser } from '@/features/auth/types'

/** Whether an account may record voice samples. Nobody may until the exam feature of an account can be switched on (#130). */
export type MayRecord = (user: SessionUser) => boolean

export const mayRecordVoiceSamples: MayRecord = () => false
