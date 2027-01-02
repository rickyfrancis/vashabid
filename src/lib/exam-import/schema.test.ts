// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, test } from 'vitest'

import { examPartKeys } from '@/features/exam/parts'
import { checkExamForm, checkExamTask } from './schema'

const example = path.resolve(import.meta.dirname, 'example')
const read = (folder: string) =>
  readdirSync(path.join(example, folder)).map((file) => JSON.parse(readFileSync(path.join(example, folder, file), 'utf8')))

const tasks = read('tasks')
const task = (part: string) => structuredClone(tasks.find((candidate) => candidate.part === part))
const problems = (value: unknown) => {
  const result = checkExamTask(value)
  return 'problems' in result ? result.problems : []
}

describe('the folder format of exam tasks', () => {
  test('the example holds a right task for every part of the exam, and a form', () => {
    expect([...new Set(tasks.map(({ part }) => part))].sort()).toEqual([...examPartKeys].sort())
    for (const value of tasks) expect({ key: value.key, problems: problems(value) }).toEqual({ key: value.key, problems: [] })
    for (const form of read('forms')) expect(checkExamForm(form)).toHaveProperty('value')
  })

  test('the document shows the example of every part as it is in the folder', () => {
    const document = readFileSync(path.resolve('docs/exam-bundle.md'), 'utf8')
    const shown = [...document.matchAll(/```json\n([\s\S]*?)```/g)].map(([, json]) => JSON.parse(json))
    for (const value of [...tasks, ...read('forms')]) expect(shown).toContainEqual(value)
    for (const phrases of read('phrases')) expect(shown).toContainEqual(phrases)
  })

  test('a wrong number of items or options names the field and both numbers', () => {
    const directory = task('lesen-1')
    directory.items.pop()
    expect(problems(directory)).toEqual([{ field: 'items', message: 'must hold 5 items, holds 4' }])

    const letter = task('lesen-5')
    letter.items[2].options.push('mit')
    expect(problems(letter)).toEqual([{ field: 'items[2].options', message: 'must hold 3 options, holds 4' }])
  })

  test('a conversation has a true/false item first, then one with three options', () => {
    const conversation = task('hoeren-3')
    conversation.items.reverse()
    expect(problems(conversation).map(({ field }) => field)).toEqual(expect.arrayContaining(['items[0].type', 'items[1].type']))
  })

  test('a missing explanation is named', () => {
    const announcement = task('hoeren-1')
    delete announcement.items[0].explanation.german
    expect(problems(announcement)).toEqual([{ field: 'items[0].explanation.german', message: 'is missing' }])
    announcement.items[0].explanation.german = '  '
    expect(problems(announcement)).toEqual([{ field: 'items[0].explanation.german', message: 'is empty' }])
  })

  test('a field the part does not have is refused, so a typo does not get lost', () => {
    expect(problems({ ...task('hoeren-1'), transkript: 'x' })[0].message).toContain('transkript')
    expect(problems({ ...task('schreiben'), part: 'schreiben-1' })[0]).toMatchObject({ field: 'part' })
  })

  test('an answer is one of the options', () => {
    const announcement = task('hoeren-1')
    announcement.items[0].answer = 'd'
    expect(problems(announcement)[0].field).toBe('items[0].answer')
  })

  test('every turn and every opinion belongs to a speaker of the transcript', () => {
    const conversation = task('hoeren-3')
    conversation.transcript.turns[1].speaker = 'nobody'
    expect(problems(conversation)).toEqual([
      { field: 'transcript.turns[1].speaker', message: 'names "nobody", who is not among the speakers' },
    ])
    const opinions = task('hoeren-4')
    opinions.items[1].speaker = 'nobody'
    expect(problems(opinions)[0].field).toBe('items[1].speaker')
  })

  test('opinions are asked for once each, and never the one of the example', () => {
    const opinions = task('hoeren-4')
    const [first] = opinions.items
    opinions.items[1].speaker = first.speaker
    opinions.items[2].speaker = opinions.example.speaker
    expect(problems(opinions)).toEqual([
      { field: 'items[1].speaker', message: `repeats the speaker "${first.speaker}"` },
      { field: 'items[2].speaker', message: `repeats the speaker "${opinions.example.speaker}"` },
    ])
  })

  test('the people are asked for in the order they first speak, the example first: the page calls them Person 1, 2, 3', () => {
    const opinions = task('hoeren-4')
    ;[opinions.items[0].speaker, opinions.items[1].speaker] = [opinions.items[1].speaker, opinions.items[0].speaker]
    expect(problems(opinions)).toEqual([{ field: 'items[1].speaker', message: 'speaks before the person of the item before it: the items follow the order the people speak in' }])

    const late = task('hoeren-4')
    const [exampleTurn] = late.transcript.turns.splice(late.transcript.turns.findIndex(({ speaker }: { speaker: string }) => speaker === late.example.speaker), 1)
    late.transcript.turns.push(exampleTurn)
    expect(problems(late)).toEqual([{ field: 'items[0].speaker', message: 'speaks before the person of the example: the example is heard first' }])
  })

  test('every speaker says something', () => {
    const conversation = task('hoeren-3')
    conversation.transcript.speakers.push({ ageGroup: 'adult', gender: 'male', key: 'stumm', name: 'Niemand' })
    expect(problems(conversation)).toEqual([{ field: 'transcript.speakers[2]', message: 'has no turn' }])
  })

  test('the options of an item differ', () => {
    const letter = task('lesen-5')
    letter.items[3].options[2] = `${letter.items[3].options[0]} `
    expect(problems(letter)).toEqual([
      { field: 'items[3].options[2]', message: `repeats the option "${letter.items[3].options[0]}"` },
    ])
  })

  test('the message for the name of a photo says what it may hold', () => {
    const photo = task('sprechen-2')
    photo.photo.file = 'photos/Markt_1.png'
    expect(problems(photo)).toEqual([
      {
        field: 'photo.file',
        message: 'must be photos/ and a name of lower-case letters, digits and hyphens that ends in .avif, .jpg, .jpeg, .png or .webp',
      },
    ])
  })

  test('opinions each get a statement of their own, and none the one of the example', () => {
    const opinions = task('hoeren-4')
    opinions.items[0].answer = opinions.example.answer
    expect(problems(opinions)).toEqual([
      { field: 'items[0].answer', message: `repeats the answer "${opinions.example.answer}"` },
    ])
  })

  test('exactly one of the five situations has no ad', () => {
    const ads = task('lesen-2')
    const none = ads.items.findIndex(({ answer }: { answer: string }) => answer === 'x')
    ads.items[none].answer = 'hgfedcba'.split('').find((letter) => !ads.items.some(({ answer }: { answer: string }) => answer === letter))
    expect(problems(ads)).toEqual([{ field: 'items', message: 'must hold one item with the answer "x", holds 0' }])
  })

  test('the letter has each gap once and in order', () => {
    const letter = task('lesen-5')
    letter.texts[0].body = letter.texts[0].body.replace('{{3}}', '{{4}}')
    expect(problems(letter)).toEqual([
      { field: 'texts[0].body', message: 'must hold the gaps {{1}} to {{6}}, each once and in order' },
    ])
  })

  test('both steps of a speaking part have words for the examiner and for the partner', () => {
    const photo = task('sprechen-2')
    photo.script = photo.script.filter(({ role, stage }: { role: string; stage: string }) => !(stage === '2B' && role === 'partner'))
    expect(problems(photo)).toEqual([{ field: 'script', message: 'has no line of the partner for 2B' }])
  })
})

describe('the topic credit of a task (#282)', () => {
  const task = (file: string) => JSON.parse(readFileSync(path.join(import.meta.dirname, 'example/tasks', file), 'utf8'))

  test('a Schreiben task may have a topicIdea; in a task of another part it is an unknown field', () => {
    expect(checkExamTask({ ...task('beispiel-schreiben.json'), topicIdea: 'Beispiel-Verlag' })).toHaveProperty('value.topicIdea', 'Beispiel-Verlag')
    expect(checkExamTask({ ...task('beispiel-hoeren-1.json'), topicIdea: 'Beispiel-Verlag' })).toEqual({ problems: [{ field: '', message: expect.stringContaining('topicIdea') }] })
    expect(checkExamTask({ ...task('beispiel-schreiben.json'), topicIdea: '' })).toEqual({ problems: [{ field: 'topicIdea', message: 'is empty' }] })
  })
})
