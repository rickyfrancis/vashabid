// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, test } from 'vitest'

import { formatCatalogueFindings, hasCatalogueErrors, readCatalogue } from './catalogue'

/** The smallest PNG there is: one pixel. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

const general = (number: number, extra: Record<string, unknown> = {}) => ({
  number,
  topic: 'grundgesetz',
  question: `Welche Frage hat die Nummer ${number}?`,
  options: ['Die erste.', 'Die zweite.', 'Die dritte.', 'Die vierte.'],
  answer: 'b',
  ...extra,
})

test('the invented example is a catalogue without findings: general questions, one with a picture, and two states', () => {
  const catalogue = readCatalogue(path.join(import.meta.dirname, 'example'))
  expect(catalogue.findings).toEqual([])
  expect(catalogue.questions).toHaveLength(10)
  expect(catalogue.questions.filter(({ picture }) => picture)).toHaveLength(1)
  expect(new Set(catalogue.questions.flatMap(({ state }) => (state ? [state] : [])))).toEqual(new Set(['baden-wuerttemberg', 'bayern']))
})

describe('reading a catalogue folder', () => {
  let directory: string
  beforeEach(() => {
    directory = mkdtempSync(path.join(tmpdir(), 'lid-catalogue-'))
  })
  afterEach(() => rmSync(directory, { force: true, recursive: true }))

  function write(file: string, content: unknown) {
    mkdirSync(path.dirname(path.join(directory, file)), { recursive: true })
    writeFileSync(path.join(directory, file), typeof content === 'string' || Buffer.isBuffer(content) ? content : JSON.stringify(content))
  }

  const messages = () => readCatalogue(directory).findings.map(({ field, file, message, severity }) => `${severity} ${file} ${field ?? ''}: ${message}`)

  test('reads general and state questions, each with its key, from lists in questions/', () => {
    write('questions/allgemein.json', [
      general(1, { explanation: { english: 'Because.', german: 'Weil.' } }),
      general(2, { picture: { alt: 'Ein rotes Haus.', credit: 'Vashabid', file: 'pictures/haus.png' } }),
    ])
    write('questions/bayern.json', [{ ...general(1), state: 'bayern', topic: 'bundesland' }])
    write('pictures/haus.png', PNG)

    const catalogue = readCatalogue(directory)
    expect(catalogue.findings).toEqual([])
    expect(hasCatalogueErrors(catalogue)).toBe(false)
    expect(catalogue.questions.map(({ key, state }) => [key, state])).toEqual([
      ['allgemein-1', null],
      ['allgemein-2', null],
      ['bayern-1', 'bayern'],
    ])
    expect(catalogue.questions[0].explanation).toEqual({ english: 'Because.', german: 'Weil.' })
    expect(formatCatalogueFindings(catalogue)).toContain('3 catalogue questions read: 2 general, 1 for a federal state; 0 errors, 0 warnings.')
  })

  test('names every mistake by file and field, and a folder with one has errors', () => {
    write('questions/a.json', [
      general(1, { options: ['Eins.', 'Zwei.', 'Drei.'] }),
      general(2, { answer: 'e', colour: 'rot' }),
      general(3, { options: ['Eins.', 'Eins.', 'Drei.', 'Vier.'] }),
      general(4, { state: 'bayern' }),
      general(5, { topic: 'bundesland' }),
      general(6, { picture: { alt: 'Ein Bild.', file: 'pictures/fehlt.png' } }),
      general(7, { picture: { alt: 'Kein Bild.', file: 'pictures/text.png' } }),
      general(8, { explanation: { german: 'Nur Deutsch.' } }),
      general(9, { state: 'atlantis', topic: 'bundesland' }),
    ])
    write('questions/b.json', [general(8), general(10, { question: ' ' })])
    write('questions/c.json', { number: 11 })
    write('questions/d.json', '{ kaputt')
    write('pictures/text.png', 'Das ist kein Bild.')
    symlinkSync(path.join(directory, 'questions/a.json'), path.join(directory, 'questions/link.json'))

    const catalogue = readCatalogue(directory)
    expect(hasCatalogueErrors(catalogue)).toBe(true)
    expect(messages()).toEqual(
      expect.arrayContaining([
        'error questions/a.json [0].options: must hold 4 options, holds 3',
        expect.stringMatching(/^error questions\/a\.json \[1\]\.answer: /),
        expect.stringMatching(/^error questions\/a\.json \[1\]: .*colour/),
        'error questions/a.json [2].options: holds the same option twice',
        'error questions/a.json [3].topic: must be "bundesland" for a state question',
        'error questions/a.json [4].topic: "bundesland" is only for state questions',
        'error questions/a.json [5].picture.file: pictures/fehlt.png does not exist',
        'error questions/a.json [6].picture.file: pictures/text.png is not a JPEG, PNG, WebP or AVIF picture',
        'error questions/a.json [7].explanation.english: is missing',
        expect.stringMatching(/^error questions\/a\.json \[8\]\.state: /),
        'error questions/b.json [0].number: is already the number of a question in questions/a.json',
        'error questions/b.json [1].question: is empty',
        'error questions/c.json : must be a list of questions',
        expect.stringMatching(/^error questions\/d\.json : is not valid JSON/),
        'error questions/link.json : is a link or no regular file: put the file itself here',
      ]),
    )
  })

  test('an empty folder holds no questions', () => {
    expect(messages()).toEqual(['error questions : holds no catalogue questions'])
  })
})
