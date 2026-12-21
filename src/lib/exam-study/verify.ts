import { gradeOf, tooShortVerdict, type Grade } from '@/features/exam-area/writing/grade'
import { gradingRequest } from '@/features/exam-area/writing/grader'
import { isTooShort } from '@/features/exam-area/writing/letter'
import type { StudyLetter } from '@/features/exam/study-types'
import { askStructured, newSpent, OverBudget, type Spent } from '@/lib/ai/offline'
import { PATIENCE } from '@/lib/ai/patience'
import { toProviderRequest } from '@/lib/ai/request'
import { a2LetterText, b1LetterText, largestLetterTexts, variantLetterTexts } from './assemble'
import { feedbackOf } from './feedback'
import { count, dollars, usage } from './format'
import { finishLetter, type Task } from './finish'
import { decideLetter, runsOf, type LetterKind, type Run } from './gate'
import { LARGEST_NOTES, largestWords, letterRequest, RETRIES, writeStudyLetter } from './writing'
import { markStale, readReport, runReport, summaryOf, writeReport, type LetterReport } from './report'
import { keepAudio, readFolder, topicWords, writeLetter, writeRewrite } from './study-folder'
import { GRADING_VERSION } from '@/features/exam-area/writing/instructions'
import { STUDY_VERSION } from './instructions'
import type { Surroundings } from './generate'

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

  const prepare = (letter: StudyLetter, text: string) => provider.prepare(toProviderRequest(gradingRequest(letter, text)))
  const textsUsd = (letter: StudyLetter, texts: [LetterKind, string][]) => texts.reduce((total, [kind, text]) => total + (isTooShort(text) ? 0 : prepare(letter, text).maxCostUsd * runsOf[kind] * ANSWERS), 0)
  const gradingUsd = (letter: StudyLetter) => textsUsd(letter, lettersOf(letter))
  // A rewrite is another letter: priced as large as a letter can be, with both variant letters.
  const rewrittenUsd = (letter: StudyLetter) => {
    const { a2, b1 } = largestLetterTexts()
    return textsUsd(letter, [['b1', b1], ['a2', a2], ['variant-first', b1], ['variant-second', b1]])
  }
  const runCount = (letter: StudyLetter) => lettersOf(letter).reduce((total, [kind]) => total + runsOf[kind], 0)
  const grading = letters.reduce((total, letter) => total + gradingUsd(letter), 0)
  print(`Grading: ${count(letters.length, 'letter')}, ${count(letters.reduce((total, letter) => total + runCount(letter), 0), 'grade')}, at most ${count(letters.reduce((total, letter) => total + runCount(letter) * ANSWERS, 0), 'request')} and ${dollars(grading)}.`)
  let rewriting = 0
  if (options.rewrite) {
    // The letter request with the most it can hold: all the words of a topic, the problems and the letter of an earlier try.
    const words = largestWords(options.words)
    // Each letter: its runs with no grade once more, then every rewrite with its request, its grading and that once more.
    rewriting = letters.reduce(
      (total, letter) => total + gradingUsd(letter) + MOST_REWRITES * (letterRequest(provider, plans, { candidate: letter, notes: LARGEST_NOTES, phrases: folder.phrases, words }).maxCostUsd * ANSWERS * (1 + RETRIES) + 2 * rewrittenUsd(letter)),
      0,
    )
    print(`Rewriting (--rewrite), if every letter fails every time: at most ${dollars(rewriting)}.`)
  }
  print(`Together at most ${dollars(grading + rewriting)}; --max-usd stops before a request that could pass ${dollars(options.maxUsd)}.`)
  if (grading + rewriting > options.maxUsd) print(`Warning: the highest cost (${dollars(grading + rewriting)}) is above --max-usd ${dollars(options.maxUsd)}: the command may stop before it is done.`)
  for (const warning of folder.warnings) print(`Warning: ${warning}`)
  if (!options.confirmed) {
    print('Nothing was sent. The same command with --yes sends the letters to the AI provider and costs money.')
    return 0
  }

  const spent = newSpent(options.maxUsd)
  const report = readReport(folder.directory)
  const graded = new Set<string>()
  const hashes = { ...folder.hashes }
  let stopped = false
  /** What is known of the letter in work, so that a stop keeps it: the runs of its file, and how far the rewriting is. */
  let partial: LetterReport['runs'] = {}
  let known: Result | undefined
  let rewrites = 0
  let lastRewrite: string[] | undefined
  try {
    for (const original of letters) {
      partial = {}
      known = undefined
      rewrites = 0
      lastRewrite = undefined
      let result = await gradeAll(original)
      if (options.rewrite) result = await withMissing(original, result)
      known = result
      // What is graded now is a rewrite, or the letter itself; the file stays the original until a rewrite passes.
      let candidate = original
      let candidateResult = result
      while (options.rewrite && !candidateResult.decision.passed && rewrites < MOST_REWRITES) {
        rewrites += 1
        const task: Task = { points: original.points, register: original.register, situation: original.situation, title: original.title, topic: original.topic }
        const others = folder.letters.filter(({ key }) => key !== original.key).map(({ key }) => key)
        const written = await writeStudyLetter(provider, plans, spent, {
          candidate: task,
          finish: (draft) => ({ ...finishLetter(draft, task, { existingKeys: others, order: original.order }), key: original.key }),
          notes: { previous: b1LetterText(candidate), problems: candidateResult.feedback },
          phrases: folder.phrases,
          words: topicWords(options.words, original.topic),
        })
        if (!written.letter) {
          print(`${original.key}: rewrite ${rewrites} gave no letter (${(written.unfit ?? []).join('; ')})`)
          lastRewrite = written.unfit
          continue
        }
        writeRewrite(folder.directory, written.letter, rewrites)
        candidate = written.letter
        partial = {}
        candidateResult = await withMissing(candidate, await gradeAll(candidate))
        if (candidateResult.decision.passed) {
          hashes[original.key] = writeLetter(folder.directory, keepAudio(original, candidate))
          result = candidateResult
        } else lastRewrite = candidateResult.decision.problems
      }
      graded.add(original.key)
      report.letters[original.key] = {
        gradingVersion: GRADING_VERSION,
        hash: hashes[original.key],
        key: original.key,
        lastRewrite: result.decision.passed ? undefined : lastRewrite,
        passed: result.decision.passed,
        problems: result.decision.problems,
        replace: options.rewrite && !result.decision.passed,
        rewrites,
        runs: result.reports,
        studyVersion: STUDY_VERSION,
      }
    }
  } catch (error) {
    if (!(error instanceof OverBudget)) throw error
    print(error.message)
    stopped = true
    const key = letters.find(({ key }) => !graded.has(key))?.key
    if (key) {
      graded.add(key)
      // The entry is about the file, which is the original: its runs, where they were all done, and where the rewriting was.
      const stop = rewrites > 0 ? `stopped by --max-usd during rewrite ${rewrites}` : 'stopped by --max-usd before every run was graded'
      report.letters[key] = {
        gradingVersion: GRADING_VERSION,
        hash: hashes[key],
        key,
        lastRewrite,
        passed: false,
        problems: [...(rewrites > 0 && known ? known.decision.problems : []), stop],
        replace: false,
        rewrites,
        runs: known ? known.reports : partial,
        stopped: true,
        studyVersion: STUDY_VERSION,
      }
    }
  } finally {
    markStale(report, hashes, graded)
    const summary = summaryOf(report, folder.letters.map(({ key }) => key))
    writeReport(folder.directory, report, summary)
    for (const line of summary) print(line)
    print(usage(spent))
  }
  return stopped || letters.some(({ key }) => !report.letters[key]?.passed) ? 1 : 0

  type Result = Awaited<ReturnType<typeof gradeAll>>

  async function gradeAll(letter: StudyLetter) {
    const runs: Record<string, Run[]> = {}
    for (const [kind, text] of lettersOf(letter)) {
      runs[kind] = []
      for (let time = 1; time <= runsOf[kind]; time += 1) {
        runs[kind].push(await gradeOnce(letter, text, spent))
        partial[kind] = runs[kind].map(runReport)
      }
    }
    return resultOf(runs)
  }

  function resultOf(runs: Record<string, Run[]>) {
    const decision = decideLetter({ a2: runs.a2, b1: runs.b1, variantFirst: runs['variant-first'], variantSecond: runs['variant-second'] })
    const feedback = (Object.entries(runs) as [LetterKind, Run[]][]).flatMap(([kind, graded]) => feedbackOf(kind, graded))
    return { decision, feedback, reports: Object.fromEntries(Object.entries(runs).map(([kind, each]) => [kind, each.map(runReport)])) as LetterReport['runs'], runs }
  }

  /** The result with what had no grade graded once more, where that is all that is wrong. */
  async function withMissing(letter: StudyLetter, result: Result): Promise<Result> {
    return !result.decision.passed && onlyMissing(result.decision.problems) ? gradeMissing(letter, result) : result
  }

  /** Grades once more the runs that came back with no grade: a rewrite is not worth paying for a cut-off answer. */
  async function gradeMissing(letter: StudyLetter, before: Result): Promise<Result> {
    const runs: Record<string, Run[]> = {}
    for (const [kind, text] of lettersOf(letter)) {
      runs[kind] = [...before.runs[kind]]
      for (const [index, run] of before.runs[kind].entries()) {
        if (!('failure' in run)) continue
        runs[kind][index] = await gradeOnce(letter, text, spent)
        partial = { ...partial, [kind]: runs[kind].map(runReport) }
      }
    }
    return resultOf(runs)
  }

  async function gradeOnce(letter: StudyLetter, text: string, spent: Spent): Promise<Run> {
    if (isTooShort(text)) return gradeOf(tooShortVerdict)
    const { schema } = gradingRequest(letter, text)
    const asked = await askStructured(() => prepare(letter, text), schema, spent, PATIENCE.grading)
    return asked.kind === 'answered' ? (gradeOf(asked.value) as Grade) : { failure: asked.kind }
  }
}

/** Whether every problem is a run that has no grade: those are worth asking again, and a rewrite is not. */
const onlyMissing = (problems: string[]) => problems.length > 0 && problems.every((problem) => /no grade \(/.test(problem))
