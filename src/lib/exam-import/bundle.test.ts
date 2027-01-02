// @vitest-environment node
import { mkdirSync, symlinkSync } from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, test } from 'vitest'

import { formatFindings, readExamBundle } from './bundle'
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
    expect(tasks).toHaveLength(15)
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

  test('a link, or anything else that is no regular file, is an error: skipped, its task would be retired', () => {
    const link = (target: string, file: string) => symlinkSync(target, path.join(copy.directory, file))
    copy.write('elsewhere.txt', copy.read('tasks/beispiel-hoeren-1.json'))
    copy.remove('tasks/beispiel-hoeren-1.json')
    link('../elsewhere.txt', 'tasks/beispiel-hoeren-1.json')
    link('../nowhere', 'tasks/mehr')
    link('../elsewhere.txt', 'forms/form-1.json')
    expect(errors().map(({ file, message }) => [file, message])).toEqual([
      ['tasks/beispiel-hoeren-1.json', 'is a link or no regular file: put the file itself here'],
      ['tasks/mehr', 'is a link or no regular file: put the file itself here'],
      ['forms/form-1.json', 'is a link or no regular file: put the file itself here'],
    ])
  })

  test('tasks and forms are folders, not files or links to nowhere', () => {
    copy.remove('forms')
    symlinkSync('nowhere', path.join(copy.directory, 'forms'))
    expect(errors()[0]).toEqual({ file: 'forms', message: 'is not a folder', severity: 'error' })
    copy.remove('tasks')
    copy.write('tasks', 'a file')
    expect(errors()[0]).toEqual({ file: 'tasks', message: 'is not a folder', severity: 'error' })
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

    test('right answers in one place, over a whole practice exam, where no part alone has enough items', () => {
      const tasks = copy.addWholeForm(1)
      const ofForm = () => findings().filter(({ file }) => file === 'forms/form-1.json')
      for (const key of tasks.filter((name) => /hoeren-[123]|lesen-3/.test(name))) {
        copy.change(`tasks/${key}.json`, (task) => {
          for (const item of task.items) item.answer = item.type === 'choice' ? 'a' : 'richtig'
        })
      }
      // Besides the 16 and the 7: Lesen 1 has a c b b a, Lesen 5 a b c a c b, Lesen 4 richtig falsch falsch.
      const all = { field: 'tasks', file: 'forms/form-1.json', severity: 'warning', task: 'form-1' }
      const few = [
        {
          ...all,
          message: 'over the parts with few such items (hoeren-1, hoeren-2, hoeren-3, lesen-3), 16 of 16 right answers with three options are "a"',
        },
        {
          ...all,
          message: 'over the parts with few such items (hoeren-3, lesen-3), 7 of 7 right answers of richtig/falsch items are "richtig"',
        },
      ]
      expect(ofForm()).toEqual([
        few[0],
        { ...all, message: 'over all parts, 20 of 27 right answers with three options are "a"' },
        few[1],
        { ...all, message: 'over all parts, 8 of 10 right answers of richtig/falsch items are "richtig"' },
      ])

      // Lesen 1 and 5 without an "a" hide the 16: 59 % of all.
      for (const part of ['lesen-1', 'lesen-5']) {
        copy.change(`tasks/form-1-${part}-1.json`, (task) => {
          task.items.forEach((item: { answer: string }, index: number) => (item.answer = index % 2 ? 'b' : 'c'))
        })
      }
      expect(ofForm()).toEqual([...few, expect.objectContaining({ message: expect.stringContaining('8 of 10') })])

      const answers = 'abc'.repeat(6).split('')
      for (const key of tasks.filter((name) => /hoeren-[123]|lesen-3/.test(name))) {
        copy.change(`tasks/${key}.json`, (task) => {
          for (const item of task.items) item.answer = item.type === 'choice' ? answers.pop() : /[12]$/.test(key) ? 'richtig' : 'falsch'
        })
      }
      expect(ofForm()).toEqual([])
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

test('opinions not asked for in the order in which they are heard are an error, no longer a warning (#146)', () => {
  const copy = bundleCopy()
  try {
    copy.change('tasks/beispiel-hoeren-4.json', (task) => task.items.reverse())
    const { findings } = readExamBundle(copy.directory)
    expect(findings.filter(({ severity, task }) => task === 'beispiel-hoeren-4' && severity === 'error').map(({ field, severity }) => [field, severity])).toEqual([
      ['items[1].speaker', 'error'],
      ['items[2].speaker', 'error'],
    ])
  } finally {
    copy.drop()
  }
})

describe('exam phrases in the bundle (#147)', () => {
  test("the example's phrases are read with their purpose, register and example", () => {
    const { findings: all, phrases } = readExamBundle(copy.directory)
    expect(phrases.map(({ key, purpose, register }) => [key, purpose, register])).toEqual([
      ['beispiel-beschweren', 'complain', 'formal'],
      ['beispiel-vorschlagen', 'suggest', 'both'],
      ['beispiel-ablehnen', 'refuse', 'formal'],
      ['beispiel-zustimmen', 'agree', 'informal'],
    ])
    expect(phrases[0]).toEqual({
      english: 'Unfortunately I have to complain about …',
      example: 'Leider muss ich mich über den Lärm im Treppenhaus beschweren.',
      german: 'Leider muss ich mich über … beschweren.',
      key: 'beispiel-beschweren',
      purpose: 'complain',
      register: 'formal',
    })
    expect(all.filter(({ file }) => file.startsWith('phrases'))).toEqual([])
  })

  test('a broken phrase is named with its key and field, and a key used twice in the folder is an error', () => {
    copy.change('phrases/beispiel.json', (phrases) => {
      phrases[0].purpose = 'grumble'
      delete phrases[1].example
      phrases[2].register = 'polite'
      phrases[3].colour = 'blue'
    })
    copy.write('phrases/zweite.json', JSON.stringify([{ ...copy.read('phrases/beispiel.json')[0], purpose: 'complain' }]))
    copy.write('phrases/not-a-list.json', '{ "key": "single" }')
    expect(errors().filter(({ file }) => file.startsWith('phrases')).map(({ field, file, message, task }) => [file, task, field, message])).toEqual([
      ['phrases/beispiel.json', 'beispiel-beschweren', 'purpose', expect.stringContaining('complain')],
      ['phrases/beispiel.json', 'beispiel-vorschlagen', 'example', 'is missing'],
      ['phrases/beispiel.json', 'beispiel-ablehnen', 'register', expect.stringContaining('formal')],
      ['phrases/beispiel.json', 'beispiel-zustimmen', '', 'Unrecognized key: "colour"'],
      ['phrases/not-a-list.json', undefined, undefined, 'must be a list of phrases'],
      ['phrases/zweite.json', 'beispiel-beschweren', 'key', 'is already the key of a phrase in phrases/beispiel.json'],
    ])
  })

  test('a bundle without phrases has none, and no error for it', () => {
    copy.remove('phrases')
    copy.remove('study')
    const { phrases } = readExamBundle(copy.directory)
    expect(phrases).toEqual([])
    expect(errors()).toEqual([])
  })
})

describe("exam items' grammar topics (#147)", () => {
  test("an item may name its grammar topic by Wörter's topic id; a malformed one is an error", () => {
    const lesen5 = readExamBundle(copy.directory).tasks.find(({ key }) => key === 'beispiel-lesen-5')!
    expect('items' in lesen5 && lesen5.items.map((item) => item.grammarTopic)).toEqual([
      undefined,
      'subordinate-clauses',
      'perfekt-haben',
      undefined,
      'subordinate-clauses',
      undefined,
    ])
    copy.change('tasks/beispiel-lesen-5.json', (task) => (task.items[0].grammarTopic = 'Adjective Endings'))
    expect(errors()).toEqual([expect.objectContaining({ field: 'items[0].grammarTopic', task: 'beispiel-lesen-5' })])
  })
})

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests reach into JSON they just read
type Sentences = any

describe('study letters and strategy pages in the bundle (#193)', () => {
  const studyFindings = () => findings().filter(({ file }) => file.startsWith('study') || file.startsWith('strategy'))
  const secondLetter = (change: (letter: Record<string, unknown>) => void = () => {}) => {
    const letter = copy.read('study/beispiel-heizung.json')
    letter.key = 'zweiter-brief'
    letter.order = 2
    letter.situation = 'Eine andere Lage, die es nur hier gibt.'
    change(letter)
    copy.write('study/zweiter-brief.json', letter)
  }

  test('the example holds one study letter and the Schreiben strategy page in both languages, and no finding', () => {
    const { studyLetters, strategyPages } = readExamBundle(copy.directory)
    expect(studyLetters.map(({ key, order }) => [key, order])).toEqual([['beispiel-heizung', 1]])
    expect(strategyPages.map(({ part, language, title }) => [part, language, title])).toEqual([
      ['schreiben', 'de', 'So funktioniert der Teil Schreiben'],
      ['schreiben', 'en', 'How the writing part works'],
      ['schreiben', 'de', 'Verbindungswörter'],
      ['schreiben', 'en', 'Linking words'],
    ])
    expect(strategyPages[1].body).toMatch(/^## What is asked\n/)
    expect(studyFindings()).toEqual([])
  })

  test('a bundle without the two folders has none, and no error for it', () => {
    copy.remove('study')
    copy.remove('strategy')
    const { studyLetters, strategyPages } = readExamBundle(copy.directory)
    expect([studyLetters, strategyPages]).toEqual([[], []])
    expect(errors()).toEqual([])
  })

  test('a broken study letter is named with its key and field; a key or an order used twice is an error', () => {
    // The copies below share the example's recordings, which only the example letter has.
    copy.removeAudio()
    copy.write('study/dritter.json', { ...copy.read('study/beispiel-heizung.json'), order: 5 })
    copy.write('study/kaputt.json', '{ "key": ')
    const broken = copy.read('study/beispiel-heizung.json')
    delete broken.situation
    copy.write('study/vierter.json', { ...broken, key: 'vierter', order: 3 })
    secondLetter((letter) => (letter.order = 1))
    expect(errors().map(({ field, file, message, task }) => [file, task, field, message])).toEqual([
      ['study/dritter.json', 'beispiel-heizung', 'key', 'is already the key of study/beispiel-heizung.json'],
      ['study/kaputt.json', undefined, undefined, expect.stringContaining('not valid JSON')],
      ['study/vierter.json', 'vierter', 'situation', 'is missing'],
      ['study/zweiter-brief.json', 'zweiter-brief', 'order', 'is already the order of study/beispiel-heizung.json'],
    ])
  })

  test('a phrase link must name an exam phrase of the bundle', () => {
    copy.change('study/beispiel-heizung.json', (letter) => (letter.sections[0].sentences[1].phrases[0].phrase = 'gibt-es-nicht'))
    expect(errors()).toEqual([
      expect.objectContaining({
        field: 'sections[0].sentences[1].phrases[0].phrase',
        file: 'study/beispiel-heizung.json',
        message: 'is not an exam phrase of the bundle: "gibt-es-nicht"',
      }),
    ])
  })

  test('a letter of 90 to 99 or 126 to 150 words is a warning, one outside 90 to 150 an error', () => {
    copy.change('study/beispiel-heizung.json', (letter) => (letter.signature = `Maria ${'Beispiel '.repeat(20).trim()}`))
    expect(studyFindings().map(({ message, severity }) => [severity, message])).toEqual([
      ['warning', 'has 143 words, usually 100 to 125'],
    ])
    copy.change('study/beispiel-heizung.json', (letter) => (letter.signature = `Maria ${'Beispiel '.repeat(40).trim()}`))
    expect(errors().map(({ message }) => message)).toEqual(['the letter has 163 words, must be 90 to 150'])
  })

  test('a situation that repeats the one of a letter task is a warning', () => {
    const task = copy.read('tasks/beispiel-schreiben.json')
    copy.change('study/beispiel-heizung.json', (letter) => (letter.situation = task.situation.toUpperCase()))
    expect(studyFindings().map(({ field, message, severity, task: key }) => [key, field, severity, message])).toEqual([
      ['beispiel-heizung', 'situation', 'warning', 'is the same as in beispiel-schreiben'],
    ])
  })

  test('words that are not on the exam word list are a warning, where a list is given', () => {
    const list = new Set(['heizung', 'wohnung', 'ich', 'wohne', 'die', 'der', 'und'])
    const { findings: all } = readExamBundle(copy.directory, { wordList: list })
    const [warning] = all.filter(({ file }) => file.startsWith('study'))
    expect(warning).toMatchObject({ field: 'german', file: 'study/beispiel-heizung.json', severity: 'warning', task: 'beispiel-heizung' })
    expect(warning.message).toMatch(/^has words that are not on the exam word list: .*Gartenstraße/)
    expect(warning.message).not.toMatch(/Heizung/)
    expect(studyFindings()).toEqual([])
  })

  test('strategy pages: front matter and Markdown are checked, and each part has one page per language', () => {
    copy.write('strategy/schreiben.fr.md', '---\npart: schreiben\nlanguage: fr\ntitle: x\n---\n\nText\n')
    mkdirSync(path.join(copy.directory, 'strategy/zweite'))
    copy.write('strategy/zweite/schreiben.en.md', '---\npart: schreiben\nlanguage: en\ntitle: Again\n---\n\nText\n')
    copy.write('strategy/ohne.md', 'No front matter\n')
    copy.write('strategy/lesen-1.en.md', '---\npart: lesen-1\nlanguage: en\ntitle: T\n---\n\n<b>no</b>\n')
    expect(errors().map(({ field, file, message }) => [file, field, message])).toEqual([
      ['strategy/lesen-1.en.md', 'body', 'line 1: HTML is not allowed'],
      ['strategy/ohne.md', undefined, 'must start with front matter between --- lines'],
      ['strategy/schreiben.fr.md', 'language', expect.stringContaining('de')],
      ['strategy/zweite/schreiben.en.md', 'language', 'is already the language of the schreiben page in strategy/schreiben.en.md'],
    ])
  })

  test('a strategy file is named after its part and language, and a front matter key is not repeated', () => {
    copy.write('strategy/anders.md', '---\npart: lesen-2\nlanguage: en\ntitle: T\n---\n\nText\n')
    copy.write('strategy/lesen-3.en.md', '---\npart: lesen-3\nlanguage: en\ntitle: A\ntitle: B\n---\n\nText\n')
    expect(errors().map(({ field, file, message }) => [file, field, message])).toEqual([
      ['strategy/anders.md', undefined, 'must be named lesen-2.en.md, after its part and language'],
      ['strategy/lesen-3.en.md', undefined, 'repeats the front matter key "title"'],
    ])
  })

  const strategyPage = (front: string, body = 'Text\n') => `---\npart: schreiben\nlanguage: en\ntitle: T\n${front}---\n\n${body}`

  test('a part may have further pages: page and order in the front matter, the page in the file name (#282)', () => {
    copy.write('strategy/schreiben.tips.en.md', strategyPage('page: tips\norder: 2\n'))
    copy.write('strategy/schreiben.mistakes.en.md', strategyPage('page: mistakes\norder: 1\n'))
    const { strategyPages } = readExamBundle(copy.directory)
    expect(errors()).toEqual([])
    expect(strategyPages.filter(({ page }) => page).map(({ language, order, page, part }) => [part, page, language, order])).toEqual([
      ['schreiben', 'linking-words', 'de', 1],
      ['schreiben', 'linking-words', 'en', 1],
      ['schreiben', 'mistakes', 'en', 1],
      ['schreiben', 'tips', 'en', 2],
    ])
    expect(strategyPages.find(({ language, page }) => language === 'en' && !page)).not.toHaveProperty('order')
  })

  test.each([
    ['a page without order', 'page: tips\n', 'schreiben.tips.en.md', 'order', 'is missing: a further page has both page and order'],
    ['an order without page', 'order: 1\n', 'schreiben.en.md', 'page', 'is missing: a further page has both page and order'],
    ['a page name with a capital', 'page: Tips\norder: 1\n', 'schreiben.Tips.en.md', 'page', 'must be lower-case letters, digits and hyphens'],
    ['a page named like a language', 'page: de\norder: 1\n', 'schreiben.de.en.md', 'page', 'must not be a language code'],
    ['an order of 0', 'page: tips\norder: 0\n', 'schreiben.tips.en.md', 'order', 'must be a whole number, 1 or more'],
    ['an order that is a word', 'page: tips\norder: first\n', 'schreiben.tips.en.md', 'order', 'must be a whole number, 1 or more'],
  ])('%s is an error (#282)', (_name, front, file, field, message) => {
    copy.remove('strategy/schreiben.en.md')
    copy.write(`strategy/${file}`, strategyPage(front))
    expect(errors().map((error) => [error.field, error.message])).toEqual([[field, message]])
  })

  test('a further page is named after part, page and language, and there is one per part, page and language (#282)', () => {
    mkdirSync(path.join(copy.directory, 'strategy/zweite'))
    copy.write('strategy/tips.en.md', strategyPage('page: tips\norder: 1\n'))
    copy.write('strategy/schreiben.more.en.md', strategyPage('page: more\norder: 2\n'))
    copy.write('strategy/zweite/schreiben.more.en.md', strategyPage('page: more\norder: 3\n'))
    expect(errors().map(({ file, message }) => [file, message])).toEqual([
      ['strategy/tips.en.md', 'must be named schreiben.tips.en.md, after its part, page and language'],
      ['strategy/zweite/schreiben.more.en.md', 'is already the language of the page "more" of schreiben in strategy/schreiben.more.en.md'],
    ])
  })

  test('dot folders and dotfiles in the two folders are neither read nor warned about, whatever they hold', () => {
    for (const folder of ['study/.rewrites', 'study/.git', 'strategy/.rewrites']) mkdirSync(path.join(copy.directory, folder))
    copy.write('study/.rewrites/heizung.json', '{ not json')
    copy.write('study/.rewrites/notiz.txt', 'x')
    copy.write('study/.git/config', 'x')
    copy.write('study/.DS_Store', 'x')
    copy.write('strategy/.rewrites/schreiben.en.md', 'no front matter')
    copy.write('strategy/.rewrites/x.bak', 'x')
    const { studyLetters, strategyPages } = readExamBundle(copy.directory)
    expect([studyLetters.length, strategyPages.length]).toEqual([1, 4])
    expect(studyFindings()).toEqual([])
    expect(errors()).toEqual([])
  })

  test('files of another kind in the two folders are a warning that names them', () => {
    copy.write('study/notizen.txt', 'x')
    copy.write('strategy/schreiben.en.md.bak', 'x')
    copy.write('strategy/brief.json', '{}')
    expect(studyFindings().map(({ file, message, severity }) => [severity, file, message])).toEqual([
      ['warning', 'strategy/brief.json', 'is not read: only .md files count in strategy/'],
      ['warning', 'strategy/schreiben.en.md.bak', 'is not read: only .md files count in strategy/'],
      ['warning', 'study/notizen.txt', 'is not read: only .json files count in study/'],
    ])
  })

  test.each([
    ['the greeting', 'greeting.phrases[0].phrase', (letter: Sentences) => letter.greeting],
    ['the opening', 'opening[0].phrases[0].phrase', (letter: Sentences) => letter.opening[0]],
    ['a B1 sentence', 'sections[1].sentences[0].phrases[0].phrase', (letter: Sentences) => letter.sections[1].sentences[0]],
    ['an A2 sentence', 'sections[2].a2[0].phrases[0].phrase', (letter: Sentences) => letter.sections[2].a2[0]],
    ['the closing', 'closing[0].phrases[0].phrase', (letter: Sentences) => letter.closing[0]],
    ['the sign-off', 'signOff.phrases[0].phrase', (letter: Sentences) => letter.signOff],
  ])('a phrase link in %s must name an exam phrase of the bundle', (_where, field, pick) => {
    copy.change('study/beispiel-heizung.json', (letter) => {
      const sentence = pick(letter)
      sentence.phrases = [{ phrase: 'gibt-es-nicht', text: sentence.german.split(' ')[0] }]
    })
    expect(errors().map((finding) => [finding.field, finding.message])).toEqual([[field, 'is not an exam phrase of the bundle: "gibt-es-nicht"']])
  })

  test('a phrase for another register than the letter is a warning; both fits every letter', () => {
    copy.change('study/beispiel-heizung.json', (letter) => (letter.register = 'informal'))
    expect(studyFindings().map(({ field, message, severity }) => [severity, field, message])).toEqual([
      ['warning', 'sections[0].sentences[1].phrases[0].phrase', 'links "beispiel-beschweren", a phrase for formal letters, in an informal letter'],
    ])
    copy.change('study/beispiel-heizung.json', (letter) => {
      letter.register = 'semi-formal'
      letter.sections[3].sentences[0].phrases = [{ phrase: 'beispiel-zustimmen', text: 'Ich bin' }]
    })
    expect(studyFindings().map(({ field, message }) => [field, message])).toEqual([
      ['sections[3].sentences[0].phrases[0].phrase', 'links "beispiel-zustimmen", a phrase for informal letters, in a semi-formal letter'],
    ])
  })

  test('the orders of the study letters must run 1 to n without gaps, or each letter off its place is a warning', () => {
    secondLetter((letter) => (letter.order = 3))
    expect(studyFindings().map(({ field, file, message, severity }) => [severity, file, field, message])).toEqual([
      ['warning', 'study/zweiter-brief.json', 'order', 'is 3, but the orders of the study letters must run 1 to 2 without gaps: this one would be 2'],
    ])
    copy.change('study/zweiter-brief.json', (letter) => (letter.order = 2))
    expect(studyFindings()).toEqual([])
  })
})

describe('the exam of a bundle (#214)', () => {
  test('is DTZ B1 where the folder has no bundle.json, and the one it names where it has', () => {
    copy.remove('bundle.json')
    expect(readExamBundle(copy.directory).exam).toBe('dtz-b1')
    copy.write('bundle.json', {})
    expect(readExamBundle(copy.directory).exam).toBe('dtz-b1')
    copy.write('bundle.json', { exam: 'lid' })
    expect(readExamBundle(copy.directory).exam).toBe('lid')
    expect(errors()).toEqual([])
  })

  test('an exam the site does not offer is an error', () => {
    copy.write('bundle.json', { exam: 'telc-b2' })
    expect(errors()).toEqual([{ field: 'exam', file: 'bundle.json', message: 'is not an exam of the site: "telc-b2" (dtz-b1, lid)', severity: 'error' }])
  })

  test('a misspelt field or a broken file is an error, never a silent DTZ B1', () => {
    copy.write('bundle.json', { exan: 'lid' })
    expect(errors()).toEqual([expect.objectContaining({ file: 'bundle.json', message: 'has the unknown field "exan"' })])
    copy.write('bundle.json', '{ "exam": ')
    expect(errors()).toEqual([expect.objectContaining({ file: 'bundle.json', message: expect.stringContaining('not valid JSON') })])
    copy.write('bundle.json', '[]')
    expect(errors()).toEqual([expect.objectContaining({ file: 'bundle.json', message: 'must be an object' })])
  })

  test.each(['Bundle.json', 'bundles.json', 'exam.JSON'])('a stray %s beside the folders is an error, never ignored', (name) => {
    copy.write(name, { exam: 'lid' })
    expect(errors()).toEqual([{ file: name, message: 'is not a file of the bundle: the only one of its kind at the top is bundle.json', severity: 'error' }])
  })

  test('the report of the study grader may stay at the top', () => {
    copy.write('study-report.json', { letters: {} })
    expect(errors()).toEqual([])
  })

  test('what the checker prints names the exam', () => {
    expect(formatFindings(readExamBundle(copy.directory))).toContain('Exam: dtz-b1 (DTZ B1).')
    copy.write('bundle.json', { exam: 'lid' })
    expect(formatFindings(readExamBundle(copy.directory))).toContain('Exam: lid (Leben in Deutschland).')
  })
})
