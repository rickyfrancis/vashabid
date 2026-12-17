// @vitest-environment node
import { afterEach, beforeEach, describe, expect, test } from 'vitest'

import { readExamBundle } from './bundle'
import { bundleCopy } from './test-support/bundle-copy'

let copy: ReturnType<typeof bundleCopy>
beforeEach(() => {
  copy = bundleCopy()
})
afterEach(() => copy.drop())

const findings = () => readExamBundle(copy.directory).findings
const errors = () => findings().filter(({ severity }) => severity === 'error')
/** Warnings other than the example form's missing parts. */
const warnings = () => findings().filter(({ file, severity }) => severity === 'warning' && !file.startsWith('forms/'))

/** The announcement of the example again, under another key and with a text of its own. */
function announcement(key: string, answer: string, pool = 'practice') {
  const task = copy.read('tasks/beispiel-hoeren-1.json')
  task.key = key
  task.pool = pool
  task.transcript.turns[0].text += ` Nummer ${key}.`
  task.items[0].prompt += ` ${key}`
  task.items[0].answer = answer
  copy.write(`tasks/${key}.json`, task)
}

describe('reading and checking an exam bundle', () => {
  test('the example has no errors, and warns only of the parts its form leaves out', () => {
    const { findings: all, forms, tasks } = readExamBundle(copy.directory)
    expect(tasks).toHaveLength(13)
    expect(forms.map(({ key }) => key)).toEqual(['form-99'])
    expect(all.map(({ file, message, severity }) => `${severity} ${file} ${message}`)).toEqual([
      'warning forms/form-99.json has no tasks of hoeren-1, hoeren-2, hoeren-3, lesen-3, schreiben, sprechen-2',
    ])
  })

  test('every broken file is named, with its task and the field', () => {
    copy.change('tasks/beispiel-hoeren-1.json', (task) => task.items[0].options.pop())
    copy.write('tasks/beispiel-hoeren-2.json', '{ "key": ')
    expect(errors()).toEqual([
      {
        field: 'items[0].options',
        file: 'tasks/beispiel-hoeren-1.json',
        message: 'must hold 3 options, holds 2',
        severity: 'error',
        task: 'beispiel-hoeren-1',
      },
      expect.objectContaining({ file: 'tasks/beispiel-hoeren-2.json', message: expect.stringContaining('not valid JSON') }),
    ])
  })

  test('a folder without tasks, or no folder at all, is an error', () => {
    copy.remove('tasks')
    expect(errors()[0]).toMatchObject({ file: 'tasks', message: 'holds no exam tasks' })
    expect(() => readExamBundle(`${copy.directory}/nowhere`)).toThrow('nowhere')
  })

  test('tasks are found in subfolders, and a key used twice is an error', () => {
    copy.write('tasks/again.json', copy.read('tasks/beispiel-hoeren-1.json'))
    expect(errors()).toEqual([
      expect.objectContaining({
        field: 'key',
        file: 'tasks/beispiel-hoeren-1.json',
        message: 'is already the key of tasks/again.json',
      }),
    ])
  })

  test('a photo must be there and be a picture', () => {
    copy.write('photos/markt.png', 'not a picture')
    expect(errors()).toEqual([
      expect.objectContaining({ field: 'photo.file', message: 'photos/markt.png is not a JPEG, PNG, WebP or AVIF picture' }),
    ])
    copy.remove('photos')
    expect(errors()).toEqual([expect.objectContaining({ field: 'photo.file', message: 'photos/markt.png does not exist' })])
  })

  describe('exam forms', () => {
    const form = 'forms/form-99.json'

    test('a task that does not exist, or is for something else, is named', () => {
      copy.change(form, (json) => {
        json.tasks[0] = 'nobody'
        json.tasks.push('beispiel-hoeren-1')
      })
      expect(errors().map(({ field, file, message }) => [file, field, message])).toEqual(
        expect.arrayContaining([
          [form, 'tasks[0]', '"nobody" is not a task of this folder'],
          [form, 'tasks[7]', '"beispiel-hoeren-1" has the pool "practice", not "form-99"'],
          ['tasks/beispiel-hoeren-4.json', 'pool', 'is "form-99", but that form does not hold the task'],
        ]),
      )
    })

    test('a part has its full number of tasks, in exam order', () => {
      announcement('ansage-a', 'a', 'form-99')
      copy.change(form, (json) => json.tasks.push('ansage-a'))
      expect(errors().map(({ message }) => message)).toEqual([
        'must hold 4 tasks of hoeren-1, holds 1',
        'must be in exam order: hoeren-1 comes before sprechen-3',
      ])
    })

    test('a pool without its form is an error', () => {
      copy.remove(form)
      expect(errors()[0]).toMatchObject({ field: 'pool', message: 'is "form-99", but there is no such form' })
    })

    test('a broken task is reported once, not again by its form', () => {
      copy.change('tasks/beispiel-lesen-1.json', (task) => task.items.pop())
      expect(errors()).toHaveLength(1)
    })
  })

  describe('warnings', () => {
    test('a text outside the usual length', () => {
      copy.change('tasks/beispiel-hoeren-1.json', (task) => {
        task.transcript.turns[0].text = 'Bitte kommen Sie morgen um neun Uhr.'
      })
      copy.change('tasks/beispiel-lesen-2.json', (task) => {
        task.texts[3].body = 'Wir singen.'
      })
      expect(warnings().map(({ field, message }) => [field, message])).toEqual([
        ['transcript', 'has 7 words, usually 30 to 90'],
        ['texts[3]', 'has 2 words, usually 15 to 70'],
      ])
    })

    test('right answers in one place, within a task', () => {
      copy.change('tasks/beispiel-lesen-1.json', (task) => {
        for (const item of task.items.slice(0, 3)) item.answer = 'a'
      })
      copy.change('tasks/beispiel-lesen-4.json', (task) => {
        for (const item of task.items) item.answer = 'falsch'
      })
      expect(warnings().map(({ message, task }) => [task, message])).toEqual([
        ['beispiel-lesen-1', '4 of 5 right answers are "a"'],
        ['beispiel-lesen-4', '3 of 3 right answers are "falsch"'],
      ])
    })

    test('right answers in one place, over the tasks of a part and pool', () => {
      for (const [key, answer] of Object.entries({ a1: 'a', a2: 'a', a3: 'a', a4: 'a', a5: 'b' })) announcement(key, answer)
      // With the example's own: 4 a, 1 b, 1 c.
      expect(warnings()).toEqual([
        { file: 'tasks', message: 'hoeren-1 in practice: 4 of 6 right answers are "a"', severity: 'warning' },
      ])
    })

    test('an option that is never right, over ten tasks', () => {
      for (let index = 0; index < 9; index += 1) announcement(`n${index}`, index % 2 ? 'b' : 'c')
      expect(warnings().map(({ message }) => message)).toEqual(['hoeren-1 in practice: none of 10 right answers is "a"'])
    })

    test('the same text or the same item twice', () => {
      const copyOf = copy.read('tasks/beispiel-hoeren-2.json')
      copy.write('tasks/zweite.json', {
        ...copyOf,
        key: 'zweite',
        transcript: {
          ...copyOf.transcript,
          turns: [{ ...copyOf.transcript.turns[0], text: copyOf.transcript.turns[0].text.replaceAll(',', ' –').toUpperCase() }],
        },
      })
      expect(warnings().map(({ field, message, task }) => [task, field, message])).toEqual([
        ['zweite', 'transcript', 'is the same as in beispiel-hoeren-2'],
        ['zweite', 'items[0]', 'is the same as in beispiel-hoeren-2'],
      ])
    })
  })
})
