import { getPayloadClient } from '../getPayload'
import { seedExamTasks } from './seedExamTasks'
import { SEED_EXAMPLE_FLAG, seedExamWordList } from './seedExamWordList'
import { seedFixtureWords } from './seedFixtureWords'
import { seedGrammarTopicLinks } from './seedGrammarTopicLinks'
import { seedLidCatalogue } from './seedLidCatalogue'
import { seedMemoryHooks } from './seedMemoryHooks'
import { seedScenarios } from './seedScenarios'
import { seedTopicTags } from './seedTopicTags'
import { seedUsers } from './seedUsers'
import type { WordLinkingSeedSummary } from './types'

function droppedLinks(kind: string, summary: WordLinkingSeedSummary): string[] {
  return summary.droppedWordLinks.map(
    (link) => `${kind} ${link.seed}: dropped the link to ${link.word} (not among the fixture words)`,
  )
}

async function runSeed(): Promise<void> {
  const payload = await getPayloadClient()
  // Users come first: an admin must exist before anything else, and nothing
  // reachable over HTTP can create one.
  const userSummary = await seedUsers(payload)
  const topicSummary = await seedTopicTags(payload)
  // Words and grammar topics come from the seed fixture (Wörter), through the
  // Wörter import's load; the seed's own links and scenarios then point at
  // them by slug.
  const wordSummary = await seedFixtureWords(payload)
  const grammarSummary = await seedGrammarTopicLinks(payload)
  const scenarioSummary = await seedScenarios(payload)
  const memoryHookSummary = await seedMemoryHooks(payload)
  const examSummary = await seedExamTasks(payload)
  // After the words: the list's entries are matched to them.
  const examWordListSummary = await seedExamWordList(payload)
  const lidSummary = await seedLidCatalogue(payload)

  payload.logger.info(
    `Users seeded: ${userSummary.created} created, ${userSummary.updated} updated, ${userSummary.unchanged} unchanged.`,
  )
  payload.logger.info(
    `Topic tags seeded: ${topicSummary.created} created, ${topicSummary.updated} updated, ${topicSummary.unchanged} unchanged.`,
  )
  if (wordSummary.removedSeedWords.length > 0) {
    payload.logger.info(
      `Old seed words replaced by the seed fixture: ${wordSummary.removedSeedWords.join(', ')}.`,
    )
  }
  payload.logger.info(
    `Words loaded from the seed fixture: ${wordSummary.created} created, ${wordSummary.untouched} untouched.`,
  )
  payload.logger.info(
    `Grammar topics loaded from the seed fixture: ${wordSummary.grammarTopics.created} created, ${wordSummary.grammarTopics.untouched} untouched.`,
  )
  payload.logger.info(
    `Grammar exercises loaded from the seed fixture: ${wordSummary.grammarExercises.created} created, ${wordSummary.grammarExercises.untouched} untouched.`,
  )
  payload.logger.info(
    `Grammar topic links seeded: ${grammarSummary.updated} updated, ${grammarSummary.unchanged} unchanged.`,
  )
  payload.logger.info(
    `Scenarios seeded: ${scenarioSummary.created} created, ${scenarioSummary.updated} updated, ${scenarioSummary.unchanged} unchanged.`,
  )
  payload.logger.info(
    `Memory hooks seeded: ${memoryHookSummary.created} created, ${memoryHookSummary.unchanged} already there.`,
  )
  payload.logger.info(
    examSummary.skipped
      ? 'Example exam tasks skipped: the database holds those of a real exam bundle.'
      : `Example exam tasks, form and phrases loaded: ${examSummary.created} created, ${examSummary.untouched} untouched.`,
  )
  payload.logger.info(
    examWordListSummary.skipped === 'not-asked'
      ? `Example exam word list not loaded: ${SEED_EXAMPLE_FLAG} is not true.`
      : examWordListSummary.skipped === 'real-list'
        ? 'Example exam word list skipped: the database holds a real one.'
        : `Example exam word list loaded: ${examWordListSummary.created} entries created.`,
  )
  payload.logger.info(
    lidSummary.skipped === 'not-asked'
      ? `Example question catalogue "Leben in Deutschland" not loaded: ${SEED_EXAMPLE_FLAG} is not true.`
      : lidSummary.skipped === 'real-catalogue'
        ? 'Example question catalogue "Leben in Deutschland" skipped: the database holds a real one.'
        : `Example question catalogue "Leben in Deutschland" loaded: ${lidSummary.created} questions created.`,
  )
  for (const line of [
    ...wordSummary.warnings,
    ...droppedLinks('Grammar topic', grammarSummary),
    ...droppedLinks('Scenario', scenarioSummary),
    ...droppedLinks('Memory hook', memoryHookSummary),
  ]) {
    payload.logger.warn(line)
  }
}

try {
  await runSeed()
  process.exit(0)
} catch (error) {
  console.error(error)
  process.exit(1)
}
