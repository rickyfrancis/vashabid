import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(() => {
  cleanup()
})

// No test calls a provider of AI: no key from the developer's environment, and no way to Anthropic.
for (const name of Object.keys(process.env)) if (/^(?:AI_|ANTHROPIC_)/.test(name)) delete process.env[name]

const realFetch = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const { hostname } = new URL(input instanceof Request ? input.url : input)
  if (/(?:^|\.)anthropic\.com$/.test(hostname)) throw new Error(`No test may call ${hostname}`)
  return realFetch(input, init)
}
