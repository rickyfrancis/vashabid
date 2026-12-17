import { AnthropicProvider } from '@/lib/ai/anthropic/adapter'
import { FakeProvider } from '@/lib/ai/fake/adapter'
import { parseAiSettings } from '@/lib/ai/settings'
import { runCalibration } from './calibrate'

/** The provider of this installation's settings; `--model` goes the way of `AI_MODEL_GRADING`, so its price is known. */
function provider(model?: string) {
  const { provider: settings, warning } = parseAiSettings({ ...process.env, ...(model !== undefined && { AI_MODEL_GRADING: model }) })
  if (!settings) throw new Error(warning ?? 'There is no AI here: set AI_PROVIDER and its key.')
  return settings.name === 'fake' ? new FakeProvider() : new AnthropicProvider(settings)
}

try {
  process.exitCode = await runCalibration(process.argv.slice(2), { print: console.info, provider })
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
