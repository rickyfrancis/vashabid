import 'server-only'

import { hasFeature } from '@/features/account-features/features'
import type { SessionUser } from '@/features/auth/types'
import type { AiService } from '@/lib/ai'
import type { GradingFailure } from './states'
import type { GradingOffer } from './types'

type Writer = Pick<SessionUser, 'accountStatus' | 'features' | 'id'>

/** Whether a learner can have letters graded. */
export async function gradingOffer(writer: Writer, ai: () => AiService): Promise<GradingOffer> {
  if (!hasFeature(writer, 'ai')) return { kind: 'unavailable' }
  const consent = await ai().consent(writer)
  if (consent.kind === 'agreed') return { kind: 'agreed', provider: consent.provider }
  return consent.kind === 'not-agreed' ? { kind: 'ask', provider: consent.provider } : { kind: 'unavailable' }
}

/** Why a letter would not be graded now, as far as that is known without asking the provider. */
export async function gradingObstacle(writer: Writer, ai: () => AiService): Promise<GradingFailure | null> {
  if (!hasFeature(writer, 'ai')) return 'not-allowed'
  const { kind } = await ai().consent(writer)
  return kind === 'agreed' ? null : kind === 'not-agreed' ? 'no-consent' : kind
}
