import { gradeOf, tooShortVerdict, type Grade } from '@/features/exam-area/writing/grade'
import { gradingRequest } from '@/features/exam-area/writing/grader'
import { isTooShort } from '@/features/exam-area/writing/letter'
import type { StudyLetter } from '@/features/exam/study-types'
import { askStructured, newSpent, OverBudget, type Spent } from '@/lib/ai/offline'
import { toProviderRequest } from '@/lib/ai/request'
import { a2LetterText, b1LetterText, variantLetterTexts } from './assemble'
import { feedbackOf } from './feedback'
import { count, dollars, usage } from './format'
import { finishLetter, type Task } from './finish'
import { decideLetter, runsOf, type LetterKind, type Run } from './gate'
import { letterRequest, RETRIES, writeStudyLetter } from './writing'
import { readReport, runReport, summaryOf, writeReport, type LetterReport } from './report'
import { readFolder, topicWords, writeLetter } from './study-folder'
import type { Surroundings } from './generate'
import { brief } from './format'
import { b1LetterText as b1Text } from './assemble'

const ANSWERS = 2
/** A letter that fails is written again at most so often, with the corrections of the grader. */
export const MOST_REWRITES = 3

export interface VerifyOptions {
  confirmed: boolean
  maxUsd: number
  only?: string
  rewrite: boolean
  words?: string
}

/** The letters the gate grades, each with its text. */
function lettersOf(letter: StudyLetter): [LetterKind, string][] {
  const variants = variantLetterTexts(letter)
  return [
    ['b1', b1LetterText(letter)],
    ['a2', a2LetterText(letter)],
    ...(variants ? ([['variant-first', variants.first], ['variant-second', variants.second]] as [LetterKind, string][]) : []),
  ]
}

/** `pnpm exam:study:verify`: grades every study letter of the folder as the site would grade a learner's, and reports. */
export async function verify(folderPath: string, options: VerifyOptions, { plans, print, provider }: Surroundings): Promise<number> {
  const folder = readFolder(folderPath)
  if (folder.problems.length > 0) {
    print(folder.problems.join('\n'))
    return 1
  }
  const letters = folder.letters.filter(({ key }) => !options.only || key === options.only)
  if (letters.length === 0) {
    print(options.only ? `There is no study letter "${options.only}" in ${folderPath}/study.` : `There are no study letters in ${folderPath}/study: run pnpm exam:study:generate first.`)
    return 1
  }

  const prepare = (letter: StudyLetter, text: string) =>
    provider.prepare({ ...toProviderRequest(gradingRequest(letter, text)), ...(plans.gate && { plan: plans.gate }) })
  const gradingUsd = (letter: StudyLetter) => lettersOf(letter).reduce((total, [kind, text]) => total + (isTooShort(text) ? 0 : prepare(letter, text).maxCostUsd * runsOf[kind] * ANSWERS), 0)
  const runCount = (letter: StudyLetter) => lettersOf(letter).reduce((total, [kind]) => total + runsOf[kind], 0)
  const grading = letters.reduce((total, letter) => total + gradingUsd(letter), 0)
  print(`Grading: ${count(letters.length, 'letter')}, ${count(letters.reduce((total, letter) => total + runCount(letter), 0), 'grade')}, at most ${count(letters.reduce((total, letter) => total + runCount(letter) * ANSWERS, 0), 'request')} and ${dollars(grading)}.`)
  let rewriting = 0
  if (options.rewrite) {
    rewriting = letters.reduce((total, letter) => total + MOST_REWRITES * (letterRequest(provider, plans, { candidate: letter, phrases: folder.phrases, words: [] }).maxCostUsd * ANSWERS * (1 + RETRIES) + gradingUsd(letter)), 0)
    print(`Rewriting (--rewrite), if every letter fails every time: at most ${dollars(rewriting)}.`)
  }
  print(`Together at most ${dollars(grading + rewriting)}; --max-usd stops before a request that could pass ${dollars(options.maxUsd)}.`)
  if (!options.confirmed) {
    print('Nothing was sent. The same command with --yes sends the letters to the AI provider and costs money.')
    return 0
  }

  const spent = newSpent(options.maxUsd)
  const report = readReport(folder.directory)
  let stopped = false
  try {
    for (const original of letters) {
      let letter = original
      let rewrites = 0
      let result = await gradeAll(letter)
      let notes: string[] = []
      while (options.rewrite && !result.decision.passed && rewrites < MOST_REWRITES) {
        rewrites += 1
        notes = result.feedback
        const task: Task = { points: letter.points, register: letter.register, situation: letter.situation, title: letter.title, topic: letter.topic }
        const others = folder.letters.filter(({ key }) => key !== letter.key).map(({ key }) => key)
        const written = await writeStudyLetter(provider, plans, spent, {
          candidate: task,
          finish: (draft) => ({ ...finishLetter(draft, task, { existingKeys: others, order: letter.order }), key: letter.key }),
          notes: { previous: b1Text(letter), problems: notes },
          phrases: folder.phrases,
          words: topicWords(options.words, letter.topic),
        })
        if (!written.letter) {
          print(`${letter.key}: rewrite ${rewrites} gave no letter (${(written.unfit ?? []).join('; ')})`)
          continue
        }
        letter = written.letter
        writeLetter(folder.directory, letter)
        result = await gradeAll(letter)
      }
      report.letters[letter.key] = { key: letter.key, passed: result.decision.passed, problems: result.decision.problems, replace: options.rewrite && !result.decision.passed, rewrites, runs: result.reports }
    }
  } catch (error) {
    if (!(error instanceof OverBudget)) throw error
    print(error.message)
    stopped = true
  } finally {
    writeReport(folder.directory, report)
    for (const line of summaryOf(report, letters.map(({ key }) => key))) print(line)
    print(usage(spent))
  }
  return stopped || letters.some(({ key }) => !report.letters[key]?.passed) ? 1 : 0

  async function gradeAll(letter: StudyLetter) {
    const runs: Record<string, Run[]> = {}
    const reports: LetterReport['runs'] = {}
    for (const [kind, text] of lettersOf(letter)) {
      runs[kind] = []
      for (let time = 1; time <= runsOf[kind]; time += 1) runs[kind].push(await gradeOnce(letter, text, spent))
      reports[kind] = runs[kind].map(runReport)
    }
    const decision = decideLetter({ a2: runs.a2, b1: runs.b1, variantFirst: runs['variant-first'], variantSecond: runs['variant-second'] })
    const feedback = (Object.entries(runs) as [LetterKind, Run[]][]).flatMap(([kind, graded]) => feedbackOf(kind, graded))
    return { decision, feedback, reports }
  }

  async function gradeOnce(letter: StudyLetter, text: string, spent: Spent): Promise<Run> {
    if (isTooShort(text)) return gradeOf(tooShortVerdict)
    const { schema } = gradingRequest(letter, text)
    const asked = await askStructured(() => prepare(letter, text), schema, spent)
    return asked.kind === 'answered' ? (gradeOf(asked.value) as Grade) : { failure: asked.kind }
  }
}
