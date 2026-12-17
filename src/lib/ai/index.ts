import 'server-only'

import { AnthropicProvider } from './anthropic/adapter'
import { FakeProvider } from './fake/adapter'
import type { AiProvider } from './provider'
import { AiService } from './service'
import { parseAiSettings, type ProviderSettings } from './settings'

export type { AiService } from './service'
export { aiFailures, pictureLimits, purposes } from './types'
export type { AiAccount, AiConsent, AiData, AiFailure, AiImage, AiRequest, AiResult, ConversationRequest, ConversationTurn, Purpose, StructuredRequest } from './types'

let shared: AiService | undefined

/** The AI as this installation has set it up. The settings are read when it is first asked for. */
export function ai(): AiService {
  if (!shared) {
    const { limits, provider } = parseAiSettings()
    shared = new AiService({ limits, provider: provider && adapter(provider) })
  }
  return shared
}

function adapter(settings: ProviderSettings): AiProvider {
  switch (settings.name) {
    case 'anthropic':
      return new AnthropicProvider(settings)
    case 'fake':
      return new FakeProvider()
  }
}
