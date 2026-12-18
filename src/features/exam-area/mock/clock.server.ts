import 'server-only'

import type { MockClock } from './service'

/**
 * How the clock of mock exams runs here. Only tests change it: `MOCK_CLOCK_FACTOR` (more than 0, up to 1) shortens every
 * time but a recording's, and `MOCK_SHORT_FORMS=true` lets forms be taken that lack parts. A live site sets neither.
 */
export function mockClock(env: Record<string, string | undefined> = process.env): MockClock {
  const factor = Number(env.MOCK_CLOCK_FACTOR)
  return { factor: factor > 0 && factor <= 1 ? factor : 1, shortForms: env.MOCK_SHORT_FORMS === 'true' }
}
