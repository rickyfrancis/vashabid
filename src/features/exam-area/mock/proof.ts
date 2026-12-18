import type { ExamTaskWithAnswers } from '@/features/exam/types'
import { letterOf } from '../item-tasks/rules'
import { provingPassages } from '../reading/proving-passages'

const GAPS = /\{\{(\d+)\}\}/g

/** The sentence of `body` around the place `at`: from after the end of the one before to its own end, or the line's. */
function sentenceAt(body: string, at: number, end = at): string {
  const before = Math.max(...['.', '!', '?', '\n'].map((mark) => body.lastIndexOf(mark, at - 1)))
  const after = body.slice(end).search(/[.!?](?=\s|$)|\n/)
  const stop = after === -1 ? body.length : end + after + (body[end + after] === '\n' ? 0 : 1)
  return body.slice(before + 1, stop).trim()
}

/**
 * The sentence that proves the answer to an item, after the written exam (#151): where the explanation quotes the text or
 * transcript in one place, the sentence around it. In a letter with gaps, the sentence around the gap with the right
 * answer in it. Null where nothing can be found: nothing is guessed.
 */
export function proofOf({ answers, explanations, task, transcript }: ExamTaskWithAnswers, index: number): null | string {
  const bodies = task.texts.length > 0 ? task.texts.map(({ body }) => body) : (transcript?.turns ?? []).map(({ text }) => text)
  if (task.part === 'lesen-5') {
    const gap = `{{${index + 1}}}`
    const body = bodies.find((each) => each.includes(gap))
    if (!body) return null
    const right = task.items[index]?.options[answers[index].charCodeAt(0) - letterOf(0).charCodeAt(0)] ?? '…'
    const at = body.indexOf(gap)
    return sentenceAt(body, at, at + gap.length).replace(GAPS, (found) => (found === gap ? right : '…'))
  }
  const [span] = provingPassages(explanations[index], bodies)
  return span ? sentenceAt(bodies[span.text], span.start, span.end) : null
}
