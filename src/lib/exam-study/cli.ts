import { AnthropicProvider } from '@/lib/ai/anthropic/adapter'
import { FakeProvider } from '@/lib/ai/fake/adapter'
import { parseAiSettings } from '@/lib/ai/settings'
import { runStudyCommand } from './command'
import { studyPlans } from './settings'

/**
 * The provider of this installation's settings, as `pnpm exam:calibrate` builds it: straight from the settings, with no
 * `AiService`, no account and none of the site's limits (ADR 0009 is for requests of learners). The key comes from the
 * environment and is never printed or logged.
 */
function provider() {
  const { provider: settings, warning } = parseAiSettings(process.env)
  if (!settings) throw new Error(warning ?? 'There is no AI here: set AI_PROVIDER and its key.')
  return settings.name === 'fake' ? new FakeProvider() : new AnthropicProvider(settings)
}

const [command, ...args] = process.argv.slice(2)
try {
  if (command !== 'generate' && command !== 'verify') throw new Error('Usage: pnpm exam:study:generate <folder> … | pnpm exam:study:verify <folder> …')
  // The provider is only built once the arguments are right, so that a usage error needs no key.
  process.exitCode = await runStudyCommand(command, args, { plans: studyPlans(process.env), print: console.info, provider: lazy(provider) })
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}

/** A provider that is made when it is first used. */
function lazy(make: () => FakeProvider | AnthropicProvider) {
  let made: FakeProvider | AnthropicProvider | undefined
  return { name: 'study', prepare: (request: Parameters<FakeProvider['prepare']>[0]) => (made ??= make()).prepare(request) }
}
