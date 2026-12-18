import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

import { examTopicKeys, type ExamTopic } from '@/features/exam/parts'
import { wordTypes, type WordType } from '@/features/words/constants'

/**
 * The exam word list as a file (`docs/exam-word-list.md`): a header, then one
 * list entry per line, `lemma,wordType,topics,word`. The real list is private
 * (ADR 0008); the repository holds a small invented example.
 */

export const LIST_HEADER = 'lemma,wordType,topics,word'

/** The invented example: the seed's list and the tests'. */
export const exampleListFile = path.resolve(import.meta.dirname, 'example/exam-word-list.csv')

/** One list entry as the file has it. */
export interface ListEntry {
  /** Lemma and word type, as a word's import key is made: how the import recognises the entry. */
  importKey: string
  lemma: string
  line: number
  /** None: the entry is listed under "Other topics". */
  topics: ExamTopic[]
  /** The slug of the one word the entry means, where its lemma and word type leave a doubt. */
  word: null | string
  wordType: WordType
}

/** A mistake of the file, by line and, where it is one, field. Every finding stops the import. */
export interface ListFinding {
  field?: 'lemma' | 'topics' | 'word' | 'wordType'
  line: number
  message: string
}

export interface ExamWordList {
  entries: ListEntry[]
  file: string
  findings: ListFinding[]
}

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const articlePattern = /^(der|die|das)\s/i

const isWordType = (value: string): value is WordType => (wordTypes as readonly string[]).includes(value)
const isTopic = (value: string): value is ExamTopic => (examTopicKeys as readonly string[]).includes(value)

/** Reads and checks the file. Needs no database. */
export function readExamWordList(file: string): ExamWordList {
  if (!existsSync(file) || !statSync(file).isFile()) throw new Error(`There is no file ${file}`)
  const lines = readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)
  const findings: ListFinding[] = []
  const entries: ListEntry[] = []

  if (lines[0]?.trim() !== LIST_HEADER) {
    return { entries, file, findings: [{ line: 1, message: `must be the header "${LIST_HEADER}"` }] }
  }

  const seen = new Map<string, number>()
  lines.forEach((text, index) => {
    const line = index + 1
    if (index === 0 || text.trim() === '' || text.trimStart().startsWith('#')) return
    const problem = (message: string, field?: ListFinding['field']) => findings.push({ field, line, message })

    if (text.includes('"')) return problem('holds a quotation mark: the file has no quoting, write the values as they are')
    // Wörter writes words composed (NFC): a file saved decomposed would match nothing.
    const fields = text.normalize('NFC').split(',').map((value) => value.trim())
    if (fields.length < 3 || fields.length > 4) {
      return problem(`has ${fields.length} fields: lemma, wordType, topics and, if needed, word`)
    }
    const [lemma, wordType, topicText, word = ''] = fields
    const before = findings.length

    if (lemma === '') problem('is empty', 'lemma')
    else if (articlePattern.test(lemma)) problem(`is "${lemma}": write a noun without its article`, 'lemma')
    if (!isWordType(wordType)) problem(`is "${wordType}", not one of ${wordTypes.join(', ')}`, 'wordType')

    const topics = topicText.split(';').map((topic) => topic.trim()).filter(Boolean)
    for (const [position, topic] of topics.entries()) {
      if (!isTopic(topic)) problem(`has "${topic}", not one of ${examTopicKeys.join(', ')}`, 'topics')
      else if (topics.indexOf(topic) < position) problem(`has "${topic}" twice`, 'topics')
    }
    if (word !== '' && !slugPattern.test(word)) {
      problem(`is "${word}", not a slug: lower-case letters, digits and hyphens`, 'word')
    }
    if (findings.length > before || !isWordType(wordType)) return

    const importKey = `${lemma}|${wordType}`
    const first = seen.get(importKey)
    if (first !== undefined) return problem(`${lemma} (${wordType}) is already on line ${first}`, 'lemma')
    seen.set(importKey, line)
    entries.push({ importKey, lemma, line, topics: topics as ExamTopic[], word: word || null, wordType })
  })

  if (entries.length === 0 && findings.length === 0) findings.push({ line: 1, message: 'the file holds no entries' })
  return { entries, file, findings }
}

export const hasListErrors = ({ findings }: ExamWordList): boolean => findings.length > 0

/** The findings as the commands print them, by line, then how many. */
export function formatListFindings({ entries, findings }: ExamWordList): string {
  return [
    ...[...findings]
      .sort((a, b) => a.line - b.line)
      .map(({ field, line, message }) => `line ${line}: error: ${field ? `${field} ` : ''}${message}`),
    `${entries.length} list entries read: ${findings.length} errors.`,
  ].join('\n')
}
