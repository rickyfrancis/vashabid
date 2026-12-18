/** A word of the better sentence (`same`, `missing`), or one the learner said instead (`said`). */
export interface DifferentWord {
  kind: 'missing' | 'said' | 'same'
  word: string
}

/** How words are compared: speech recognition writes no punctuation the learner chose, nor "ß". */
const comparable = (word: string) => word.normalize('NFC').toLowerCase().replaceAll('ß', 'ss').replace(/[^\p{L}\p{M}\p{N}]/gu, '')

const wordsOf = (text: string) => text.split(/\s+/).filter((word) => comparable(word) !== '')

/**
 * Where what the learner said again differs from the better sentence, word by word: the longest common sequence of
 * words is the same, the rest is missing or said instead. Not graded: it shows what to practise.
 */
export function difference(better: string, said: string): DifferentWord[] {
  const a = wordsOf(better)
  const b = wordsOf(said)
  const common = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      common[i][j] = comparable(a[i]) === comparable(b[j]) ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1])
    }
  }
  const words: DifferentWord[] = []
  let [i, j] = [0, 0]
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && comparable(a[i]) === comparable(b[j])) {
      words.push({ kind: 'same', word: a[i] })
      i += 1
      j += 1
    } else if (j >= b.length || (i < a.length && common[i + 1][j] >= common[i][j + 1])) {
      words.push({ kind: 'missing', word: a[i] })
      i += 1
    } else {
      words.push({ kind: 'said', word: b[j] })
      j += 1
    }
  }
  return words
}
