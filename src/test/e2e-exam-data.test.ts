// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'

import { removeForm } from '../../tests/e2e/support/exam-data'

/** The e2e data helper that writes to the database directly (#184): it must know which database, and clean up for real. */
describe('the exam data helper of the browser tests', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
  })

  it.each(['CI', 'PLAYWRIGHT_TEST_BASE_URL'])('refuses to guess the database in a gate run (%s set), and reads no .env.local', async (gate) => {
    vi.stubEnv('CI', '')
    vi.stubEnv('PLAYWRIGHT_TEST_BASE_URL', '')
    vi.stubEnv(gate, 'x')
    vi.stubEnv('DATABASE_URL', '')
    const read = vi.spyOn(process, 'loadEnvFile').mockImplementation(() => {})
    await expect(removeForm(1)).rejects.toThrow(/DATABASE_URL/)
    expect(read).not.toHaveBeenCalled()
  })

  it.skipIf(!process.env.DATABASE_URL)('says when there was nothing to clean up', async () => {
    await expect(removeForm(-1)).rejects.toThrow(/was not removed/)
  })
})
