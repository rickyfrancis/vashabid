// @vitest-environment node
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, test } from 'vitest'

import { checkStrategyPage, checkStudyLetter, studyLetterWords } from './study-schema'

const example = path.resolve(import.meta.dirname, 'example')
const letter = () => JSON.parse(readFileSync(path.join(example, 'study/beispiel-heizung.json'), 'utf8'))
const problems = (value: unknown) => {
  const result = checkStudyLetter(value)
  return 'problems' in result ? result.problems : []
}

describe('the folder format of study letters', () => {
  test('the example is a right study letter of about 124 words', () => {
    expect(problems(letter())).toEqual([])
    expect(studyLetterWords(letter())).toBe(124)
  })

  test('an unknown field, a wrong register and a topic that is none of the 14 are errors', () => {
    const value = letter()
    value.colour = 'red'
    value.register = 'rude'
    value.topic = 'wetter'
    expect(problems(value).map(({ field }) => field).sort()).toEqual(['', 'register', 'topic'])
  })

  test('there are four points, and four sections in point order', () => {
    const points = letter()
    points.points.pop()
    expect(problems(points)).toEqual([{ field: 'points', message: 'must hold 4 points, holds 3' }])

    const sections = letter()
    sections.sections.reverse()
    expect(problems(sections).map(({ field }) => field)).toEqual(expect.arrayContaining(['sections[0].point', 'sections[3].point']))

    const short = letter()
    for (const section of short.sections) section.sentences.forEach((sentence: object) => Object.assign(sentence, { german: 'Kalt.', phrases: undefined, variants: undefined }))
    expect(problems(short)).toEqual([{ field: '', message: expect.stringMatching(/^the letter has \d+ words, must be 90 to 150$/) }])
  })

  test('the four criteria and every translation are there', () => {
    const value = letter()
    delete value.criteria.vocabulary
    value.sections[0].whyB1.bangla = ' '
    expect(problems(value).map(({ field }) => field).sort()).toEqual(['criteria.vocabulary', 'sections[0].whyB1.bangla'])
  })
})

const page = () => ({ language: 'en', part: 'schreiben', title: 'How it works', body: '## Heading\n\nA **bold** and *italic* word.\n\n- one\n- two\n\n1. first\n2. second\n' })
const pageProblems = (value: unknown) => {
  const result = checkStrategyPage(value)
  return 'problems' in result ? result.problems : []
}

describe('the folder format of strategy pages', () => {
  test('a page of allowed Markdown is right', () => {
    expect(pageProblems(page())).toEqual([])
  })

  test('the part and the language must be allowed', () => {
    const value = { ...page(), language: 'fr', part: 'kochen' }
    expect(pageProblems(value).map(({ field }) => field)).toEqual(['part', 'language'])
    expect(pageProblems({ ...page(), part: 'hoeren-3' })).toEqual([])
  })

  test.each([
    ['html', 'Text <b>x</b>\n', 'line 1: HTML is not allowed'],
    ['a link', 'See [here](https://example.com)\n', 'line 1: links are not allowed'],
    ['an image', '![alt](a.png)\n', 'line 1: images are not allowed'],
    ['a deeper heading', '### Deep\n', 'line 1: only ## headings are allowed'],
    ['a code block', '```\ncode\n```\n', 'line 1: code is not allowed'],
    ['a bare web address', 'Go to https://example.com now\n', 'line 1: links are not allowed'],
  ])('%s in the body is an error', (_name, body, message) => {
    expect(pageProblems({ ...page(), body })).toEqual([{ field: 'body', message }])
  })
})

describe('the document of the format', () => {
  const document = readFileSync(path.resolve('docs/exam-bundle.md'), 'utf8')

  test('shows the example study letter as it is in the folder', () => {
    const shown = [...document.matchAll(/```json\n([\s\S]*?)```/g)].map(([, json]) => JSON.parse(json))
    expect(shown).toContainEqual(letter())
  })

  test('shows both example strategy pages as they are in the folder', () => {
    for (const file of ['schreiben.en.md', 'schreiben.de.md']) {
      expect(document).toContain('````markdown\n' + readFileSync(path.join(example, 'strategy', file), 'utf8') + '````')
    }
  })
})
