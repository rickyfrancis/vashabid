/**
 * The placement test's rules (#56), without any data access: which batch to
 * ask about next, and which starting batch the answers so far suggest.
 *
 * Words are asked in groups of about five from one batch. A group with at
 * least four right counts as "knows this batch", and the next group comes from
 * further up, otherwise from further down. With four options a group of
 * unknown words is guessed right about once in 64 times, so no single group
 * decides: the test keeps a weight for every batch that could be the starting
 * batch, each group moves the weights, and the next group is asked where half
 * the weight lies on either side. A lucky group far up is thereby asked about again.
 */

/** A batch as the test sees it, in batch order. */
export interface PlacementBatch {
  /** How many of its words the test can ask. */
  askable: number
  batch: number
  /** All its words: those a starting batch above it counts as known. */
  words: number
}

/** One answer, in the order given: the batch of the word asked, and whether it was right. */
export interface PlacementAnswer {
  batch: number
  right: boolean
}

export type PlacementStep =
  | { batch: number; kind: 'ask' }
  | { batch: number; kind: 'suggest'; wordsBefore: number }
  /** Not answers this test could have led to. */
  | { kind: 'invalid' }

export const MAX_PLACEMENT_QUESTIONS = 30

const GROUP_SIZE = 5
/** How often a group passes although the batch is not known (luck), and fails although it is (slips). */
const LUCKY_PASS = 0.05
const UNLUCKY_FAIL = 0.1
/** The test ends once this much weight lies on the suggested batch and the one or two after it. */
const SURE = 0.8
/** It does not end below the last batch while the last batch is still this likely. */
const LAST_BATCH_OPEN = 0.1

const sum = (weights: readonly number[]) => weights.reduce((total, weight) => total + weight, 0)

/** The highest batch backed by a passed group that later groups have not made unlikely; else the first. */
function suggested(weights: readonly number[], passed: readonly number[]): number {
  return Math.max(0, ...passed.filter((index) => sum(weights.slice(index)) >= 0.5))
}

function isSure(weights: readonly number[], index: number): boolean {
  // One batch more or less matters most among the first ones.
  const near = 1 + Math.min(2, Math.floor(index / 5))
  const last = weights.length - 1
  return (
    sum(weights.slice(index, index + near)) >= SURE &&
    (index === last || weights[last] < LAST_BATCH_OPEN)
  )
}

/** Every group passed so far and this close to the end: ask about the last step at once. */
const NEAR_THE_END = 5

/**
 * The starting batch to test next: the one that splits the weight most evenly,
 * of those whose batch before it still has words to ask. Null when none has.
 */
function mostTelling(
  weights: readonly number[],
  left: readonly number[],
  onlyPassed: boolean,
): number | null {
  const last = weights.length - 1
  let best: number | null = null
  let above = 1
  let distance = Infinity
  for (let index = 1; index <= last; index++) {
    above -= weights[index - 1]
    if (left[index - 1] > 0 && Math.abs(above - 0.5) < distance) {
      best = index
      distance = Math.abs(above - 0.5)
    }
  }
  const finish = onlyPassed && best !== null && last - best <= NEAR_THE_END && left[last - 1] > 0
  return finish ? last : best
}

/**
 * The next batch to ask about, or the suggested starting batch. Stopped early,
 * the suggestion comes from the finished groups; with none, it is the first batch.
 */
export function nextPlacementStep({
  answers,
  batches,
  stopped = false,
}: {
  answers: readonly PlacementAnswer[]
  batches: readonly PlacementBatch[]
  stopped?: boolean
}): PlacementStep {
  const suggest = (index: number): PlacementStep => ({
    batch: batches[index]?.batch ?? 1,
    kind: 'suggest',
    wordsBefore: batches.slice(0, index).reduce((total, { words }) => total + words, 0),
  })

  // weights[i]: how likely batches[i] is the right starting batch, so that every batch before it is known.
  let weights = batches.map(() => 1 / batches.length)
  const passed: number[] = []
  const left = batches.map(({ askable }) => askable)
  let failed = false
  let next = 0
  for (;;) {
    const suggestion = suggested(weights, passed)
    const end = (): PlacementStep => (next < answers.length ? { kind: 'invalid' } : suggest(suggestion))
    if (isSure(weights, suggestion)) return end()

    const start = mostTelling(weights, left, passed.length > 0 && !failed)
    if (start === null) return end()

    // A full group may have one wrong answer; the shorter one of a batch with fewer words left, none.
    const size = Math.min(GROUP_SIZE, left[start - 1])
    const mayMiss = size === GROUP_SIZE ? 1 : 0
    let right = 0
    let wrong = 0
    while (right < size - mayMiss && wrong <= mayMiss) {
      if (next === MAX_PLACEMENT_QUESTIONS) return end()
      const { batch } = batches[start - 1]
      if (next === answers.length) return stopped ? suggest(suggestion) : { batch, kind: 'ask' }
      if (answers[next].batch !== batch) return { kind: 'invalid' }
      left[start - 1]--
      if (answers[next++].right) right++
      else wrong++
    }

    const pass = wrong <= mayMiss
    if (pass) passed.push(start)
    else failed = true
    const moved = weights.map((weight, index) =>
      index >= start
        ? weight * (pass ? 1 - UNLUCKY_FAIL : UNLUCKY_FAIL)
        : weight * (pass ? LUCKY_PASS : 1 - LUCKY_PASS),
    )
    const total = sum(moved)
    weights = moved.map((weight) => weight / total)
  }
}
