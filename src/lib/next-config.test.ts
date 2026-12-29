// @vitest-environment node
import { describe, expect, it } from 'vitest'

describe('what the server writes down', () => {
  // `next dev` would write every Server Action with its arguments, a learner's position among them (#257).
  it('does not include the arguments of Server Actions', async () => {
    const { default: config } = await import('../../next.config')
    expect(config.logging).toMatchObject({ serverFunctions: false })
  })
})
