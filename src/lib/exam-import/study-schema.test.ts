// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, test } from 'vitest'

import { checkStrategyPage, checkStudyLetter, studyLetterWords } from './study-schema'

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests reach into JSON they just read
type Json = any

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
    short.sections.pop()
    expect(problems(short)).toEqual([{ field: 'sections', message: 'must hold 4 sections, holds 3' }])
  })

  const clone = (change: (letter: Json) => void) => {
    const value = letter()
    change(value)
    return value
  }
  const sentence = (letterValue: Json) => structuredClone(letterValue.opening[0])
  const withIds = (sentences: Json[]) => sentences.map((one, index) => ({ ...one, id: `${one.id}-extra-${index}` }))

  test.each([
    ['opening', 'below', (v: Json) => (v.opening = []), 'must hold 1 to 2 sentences, holds 0'],
    ['opening', 'above', (v: Json) => v.opening.push(...withIds([sentence(v), sentence(v)])), 'must hold 1 to 2 sentences, holds 3'],
    ['closing', 'below', (v: Json) => (v.closing = []), 'must hold 1 to 2 sentences, holds 0'],
    ['closing', 'above', (v: Json) => v.closing.push(...withIds([sentence(v), sentence(v)])), 'must hold 1 to 2 sentences, holds 3'],
    ['sections[2].sentences', 'below', (v: Json) => (v.sections[2].sentences = v.sections[2].sentences.slice(0, 1)), 'must hold 2 to 3 sentences, holds 1'],
    ['sections[2].sentences', 'above', (v: Json) => v.sections[2].sentences.push(...withIds([sentence(v), sentence(v)])), 'must hold 2 to 3 sentences, holds 4'],
    ['sections[3].a2', 'below', (v: Json) => (v.sections[3].a2 = []), 'must hold 1 to 2 sentences, holds 0'],
    ['sections[3].a2', 'above', (v: Json) => v.sections[3].a2.push(...withIds([sentence(v), sentence(v)])), 'must hold 1 to 2 sentences, holds 3'],
  ])('the sentences of %s, %s the bounds, are an error', (field, _side, change, message) => {
    expect(problems(clone(change))).toContainEqual({ field, message })
  })

  test('a sentence id used twice is an error in every part of the letter', () => {
    const a2 = clone((v) => (v.sections[1].a2[0].id = v.greeting.id))
    expect(problems(a2)).toEqual([{ field: 'sections[1].a2[0].id', message: 'repeats the sentence id "greeting"' }])
    const signOff = clone((v) => (v.signOff.id = v.closing[0].id))
    expect(problems(signOff)).toEqual([{ field: 'signOff.id', message: 'repeats the sentence id "closing-1"' }])
  })

  test('a phrase text that is not in the German is an error, in the greeting too', () => {
    const value = clone((v) => (v.greeting.phrases = [{ phrase: 'beispiel-zustimmen', text: 'Hallo' }]))
    expect(problems(value)).toEqual([{ field: 'greeting.phrases[0].text', message: 'is not in the sentence: "Hallo"' }])
  })

  test('a variant text that is not in the German is an error', () => {
    const value = clone((v) => (v.sections[0].a2[0].variants = [{ options: ['x', 'y'], text: 'Nicht da' }]))
    expect(problems(value)).toEqual([{ field: 'sections[0].a2[0].variants[0].text', message: 'is not in the sentence: "Nicht da"' }])
  })

  test('a variant option equal to its text is an error', () => {
    const value = clone((v) => (v.sections[2].sentences[0].variants[0].options = ['Deshalb bitte ich Sie', 'Darum bitte ich Sie']))
    expect(problems(value)).toEqual([{ field: 'sections[2].sentences[0].variants[0].options[0]', message: 'is the text itself' }])
  })

  test('a repeated variant option is an error', () => {
    const value = clone((v) => (v.sections[2].sentences[0].variants[0].options = ['Darum bitte ich Sie', 'Darum bitte ich Sie']))
    expect(problems(value)).toEqual([{ field: 'sections[2].sentences[0].variants[0].options[1]', message: 'repeats the option "Darum bitte ich Sie"' }])
  })

  test.each([
    [1, 'must hold 2 to 3 options, holds 1'],
    [4, 'must hold 2 to 3 options, holds 4'],
  ])('a variant with %i options is an error', (count, message) => {
    const value = clone((v) => (v.sections[2].sentences[0].variants[0].options = Array.from({ length: count }, (_, index) => `Weg ${index}`)))
    expect(problems(value)).toEqual([{ field: 'sections[2].sentences[0].variants[0].options', message }])
  })

  test('a phrase table entry that names no sentence is an error', () => {
    const value = clone((v) => v.phraseTable.push({ purpose: 'agree', sentence: 'p9-9' }))
    expect(problems(value)).toEqual([{ field: 'phraseTable[4].sentence', message: 'is not a sentence id of the letter: "p9-9"' }])
  })

  test('a phrase or variant text that stands twice in its sentence is an error: the page could not tell which to mark', () => {
    const once = clone((v) => {
      v.sections[1].sentences[1].german = 'Leider ging es nicht, leider.'
      v.sections[1].sentences[1].phrases = [{ phrase: 'beispiel-beschweren', text: 'Leider' }]
    })
    // "Leider" and "leider" differ in case: one match.
    expect(problems(once)).toEqual([])
    const twice = clone((v) => {
      v.sections[1].sentences[1].german = 'Es ging nicht, es ging wirklich nicht.'
      v.sections[1].sentences[1].phrases = [{ phrase: 'beispiel-beschweren', text: 'ging' }]
    })
    expect(problems(twice)).toContainEqual({ field: 'sections[1].sentences[1].phrases[0].text', message: 'stands 2 times in the sentence: "ging"' })
    const variantTwice = clone((v) => {
      v.sections[1].sentences[0].german = 'Ich warte, ich warte.'
      v.sections[1].sentences[0].variants = [{ options: ['bleibe', 'harre'], text: 'warte' }]
    })
    expect(problems(variantTwice)).toContainEqual({ field: 'sections[1].sentences[0].variants[0].text', message: 'stands 2 times in the sentence: "warte"' })
  })

  test('spans that overlap in one sentence are an error: phrase with phrase, variant with variant, phrase with variant', () => {
    const value = clone((v) => {
      const [first, second] = v.sections[0].sentences
      first.german = 'Seit einer Woche bleibt die Heizung kalt.'
      first.phrases = [
        { phrase: 'beispiel-beschweren', text: 'Seit einer Woche' },
        { phrase: 'beispiel-zustimmen', text: 'einer Woche bleibt' },
      ]
      first.variants = [{ options: ['Schon lange', 'Lange'], text: 'Woche bleibt die' }]
      second.german = 'Leider muss ich mich darüber beschweren.'
      second.phrases = undefined
      second.variants = [
        { options: ['a', 'b'], text: 'muss ich mich' },
        { options: ['c', 'd'], text: 'ich mich darüber' },
      ]
    })
    expect(problems(value)).toEqual([
      { field: 'sections[0].sentences[0].phrases[1].text', message: 'overlaps "Seit einer Woche" in the same sentence' },
      { field: 'sections[0].sentences[0].variants[0].text', message: 'overlaps "Seit einer Woche" in the same sentence' },
      { field: 'sections[0].sentences[1].variants[1].text', message: 'overlaps "muss ich mich" in the same sentence' },
    ])
  })

  test.each([
    ['order', (v: Json) => (v.order = 0), 'order', 'must be 1 or more'],
    ['order', (v: Json) => (v.order = 1.5), 'order', 'Invalid input: expected int, received number'],
    ['audio', (v: Json) => (v.greeting.audio = 'a/b.mp3'), 'greeting.audio', 'must be a file name'],
    ['audio', (v: Json) => (v.signOff.audio = '.hidden'), 'signOff.audio', 'must be a file name'],
    ['id', (v: Json) => (v.greeting.id = 'Gruss_1'), 'greeting.id', 'must be lower-case letters, digits and hyphens'],
    ['id', (v: Json) => (v.closing[0].id = 'zwei Wörter'), 'closing[0].id', 'must be lower-case letters, digits and hyphens'],
    ['phrases', (v: Json) => (v.greeting.phrases = []), 'greeting.phrases', 'is empty'],
    ['variants', (v: Json) => (v.greeting.variants = []), 'greeting.variants', 'is empty'],
  ])('the %s rule: %#', (_rule, change, field, message) => {
    expect(problems(clone(change))).toEqual([{ field, message }])
  })

  test('the B1 letter has 90 to 150 words', () => {
    const long = letter()
    long.signature = 'Maria Beispiel ' + 'Wort '.repeat(30).trim()
    expect(problems(long)).toEqual([{ field: '', message: 'the letter has 154 words, must be 90 to 150' }])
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

  test('tables with or without alignment colons, bold and italic in cells, and folded sections are allowed (#282)', () => {
    const body = '## Words\n\n| German | English |\n| --- | :---: |\n| **weil** | *because* |\n|trotzdem||\n\n## + Answers\n\n1. weil\n\n| a |\n|:-|\n| b |\n\n## Next\n\nText.\n'
    expect(pageProblems({ ...page(), body })).toEqual([])
  })

  test('an unknown part is an error that names the parts', () => {
    expect(pageProblems({ ...page(), part: 'kochen' })).toEqual([{ field: 'part', message: expect.stringContaining('schreiben') }])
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
    ['a backtick', 'Use `this` word\n', 'line 1: code is not allowed'],
    ['a pipe in a line of text', 'a | b\n', 'line 1: a table row starts and ends with |'],
    ['a row without its last pipe', '| a | b\n| --- | --- |\n| c | d |\n', 'line 1: a table row starts and ends with |'],
    ['a table without a line of dashes', '| a | b |\n', 'line 1: a table needs a line of dashes under its header row'],
    ['a second row that is no line of dashes', '| a | b |\n| c | d |\n', 'line 2: a table needs a line of dashes under its header row'],
    ['a line of dashes of another width', '| a | b |\n| --- |\n| c | d |\n', 'line 2: has 1 cells, the header row has 2'],
    ['a short row', '| a | b |\n| --- | --- |\n| c |\n', 'line 3: has 1 cells, the header row has 2'],
    ['a long row', 'Text\n\n| a |\n| - |\n| c | d |\n', 'line 5: has 2 cells, the header row has 1'],
    ['a table without rows', '| a | b |\n| --- | --- |\n', 'line 2: a table needs a row under its line of dashes'],
    ['a literal pipe in a cell', '| a | b |\n| --- | --- |\n| c \\| d | e |\n', 'line 3: a | inside a cell is not supported'],
    ['a link in a cell', '| a |\n| - |\n| [x](y) |\n', 'line 3: links are not allowed'],
    ['code in a cell', '| a |\n| - |\n| `x` |\n', 'line 3: code is not allowed'],
    ['HTML in a header', '| <b>a</b> |\n| - |\n| x |\n', 'line 1: HTML is not allowed'],
    ['a folded section without a title', '## +\n\nText\n', 'line 1: a folded section needs a title'],
    ['a folded heading of another depth', '### + Answers\n', 'line 1: only ## headings are allowed'],
    ['strikethrough', 'a ~~gone~~ word\n', 'line 1: strikethrough is not allowed'],
    ['a nested list', '- one\n  - two\n', 'line 2: nested lists are not allowed'],
    ['a nested numbered list', '1. one\n   1. two\n', 'line 2: nested lists are not allowed'],
    ['a deeper heading', '### Deep\n', 'line 1: only ## headings are allowed'],
    ['a code block', '```\ncode\n```\n', 'line 1: code is not allowed'],
    ['a bare web address', 'Go to https://example.com now\n', 'line 1: links are not allowed'],
    ['an angle bracket', 'a < b\n', 'line 1: < and > are not allowed'],
    ['a quote', '> quoted\n', 'line 1: < and > are not allowed'],
    ['an underlined heading', 'Heading\n=======\n', 'line 2: setext headings are not allowed'],
    ['a dashed heading', 'Heading\n---\n', 'line 2: setext headings are not allowed'],
    ['a horizontal rule', 'Text\n\n***\n', 'line 3: horizontal rules are not allowed'],
    ['a rule of dashes', 'Text\n\n- - -\n', 'line 3: horizontal rules are not allowed'],
    ['an indented line', 'Text\n\n    indented\n', 'line 3: indented code is not allowed'],
    ['a 1) list', '1) one\n', 'line 1: write numbered lists with "1."'],
    ['underscore bold', 'a __bold__ word\n', 'line 1: write bold with ** and italic with *'],
    ['underscore italic', 'an _italic_ word\n', 'line 1: write bold with ** and italic with *'],
    ['a reference link', 'See [the page][1]\n', 'line 1: links are not allowed'],
    ['a reference definition', '[1]: https://example.com\n', 'line 1: links are not allowed'],
    ['a link with a space', 'See [here] (a)\n', 'line 1: links are not allowed'],
  ])('%s in the body is an error', (_name, body, message) => {
    expect(pageProblems({ ...page(), body })).toEqual([{ field: 'body', message }])
  })
})

describe('the document of the format', () => {
  const document = readFileSync(path.resolve('docs/exam-bundle.md'), 'utf8')

  test('shows the example study letter as it is in the folder', () => {
    const shown = [...document.matchAll(/```json\n([\s\S]*?)```/g)].map(([, json]) => JSON.parse(json))
    // The document leaves out the names of recordings: `pnpm exam:audio` writes them.
    const withoutAudio = (value: unknown): unknown => JSON.parse(JSON.stringify(value, (key, each) => (key === 'audio' ? undefined : each)))
    expect(shown).toContainEqual(withoutAudio(letter()))
  })

  test('shows the example strategy pages as they are in the folder', () => {
    for (const file of readdirSync(path.join(example, 'strategy'))) {
      expect(document).toContain('````markdown\n' + readFileSync(path.join(example, 'strategy', file), 'utf8') + '````')
    }
  })
})

describe('the topic credit (#282)', () => {
  const credited = (topicIdea: unknown) => problems({ ...letter(), topicIdea })

  test('a study letter may name where the idea for its topic came from, in 1 to 60 characters on one line', () => {
    expect(credited('Beispiel-Verlag')).toEqual([])
    expect(credited('x'.repeat(60))).toEqual([])
    expect(credited('  ')).toEqual([{ field: 'topicIdea', message: 'is empty' }])
    expect(credited('x'.repeat(61))).toEqual([{ field: 'topicIdea', message: 'must be 60 characters at most' }])
    expect(credited('Beispiel\nVerlag')).toEqual([{ field: 'topicIdea', message: 'must be one line' }])
  })
})
