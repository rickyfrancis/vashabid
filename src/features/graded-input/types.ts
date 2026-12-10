import type { GradedInputLink } from '@payload-types'

import type { CefrLevel } from '@/lib/content/cefr'

/** One graded-input link on the graded-input page. */
export interface GradedInputLinkViewModel {
  account: GradedInputLink['account']
  /** The CEFR range; `estimated` when Wörter estimated it rather than the publisher. */
  cefr: { estimated: boolean; max: CefrLevel; min: CefrLevel }
  /** A finished source (no new episodes). */
  complete: boolean
  description: string
  free: boolean
  /** The batch from which the source fits. */
  fromBatch: number
  id: number
  kinds: NonNullable<GradedInputLink['kinds']>
  licenseNote: string
  name: string
  publisher: string
  termsUrl: null | string
  transcript: GradedInputLink['transcript']
  /** The batch after which it gets too easy; none for the hardest sources. */
  untilBatch: null | number
  url: string
}

export interface GradedInputPageViewModel {
  links: GradedInputLinkViewModel[]
}
