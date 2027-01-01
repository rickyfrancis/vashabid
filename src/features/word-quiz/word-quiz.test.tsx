import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import enMessages from '../../../messages/en.json'
import { fireEvent, render, screen, within } from '@/test/render'
import type { WordQuizQuestion } from './questions'
import { WordQuiz } from './word-quiz'

const questions: WordQuizQuestion[] = [
  { answer: 'house', german: 'Haus', options: ['tree', 'house', 'dog', 'city'], type: 'meaning' },
  { answer: 'das', noun: 'Haus', type: 'article' },
  { accepted: ['Häuser'], after: ' sind alt.', answer: 'Häuser', before: 'Die ', hint: 'Haus', translation: 'The houses are old.', type: 'gap' },
  {
    accepted: ['Haus', 'das Haus'],
    answer: 'das Haus',
    commonsFileUrl: 'https://commons.wikimedia.org/wiki/File:De-Haus.ogg',
    recordingUrl: 'https://upload.wikimedia.org/x/De-Haus.ogg',
    type: 'listening',
  },
]

function show(shown = questions) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <WordQuiz questions={shown} />
    </NextIntlClientProvider>,
  )
}

const card = (name: string) => within(screen.getByRole('group', { name }))
const verdict = (name: string) => card(name).getByRole('status').textContent
const check = (name: string) => fireEvent.click(card(name).getByRole('button', { name: 'Check' }))
const write = (name: string, value: string) => fireEvent.change(card(name).getByRole('textbox'), { target: { value } })

describe('the word quiz', () => {
  test('says that it is practice only', () => {
    show()

    expect(screen.getByRole('region', { name: 'Practise this word' }).textContent).toContain("don't change your reviews")
  })

  test('is left out without questions', () => {
    expect(show([]).container.innerHTML).toBe('')
  })

  test('says in words whether a choice is right, with the right answer', () => {
    show()
    fireEvent.click(card('Meaning').getByRole('radio', { name: 'tree' }))
    check('Meaning')
    fireEvent.click(card('Article').getByRole('radio', { name: 'das' }))
    check('Article')

    expect(verdict('Meaning')).toBe('Not right. The answer is house.')
    expect(verdict('Article')).toBe('Right. The answer is das.')
  })

  test('asks for a choice or some writing before it checks', () => {
    show()
    check('Meaning')
    check('Fill the gap')

    expect(verdict('Meaning')).toBe('Choose an answer first.')
    expect(verdict('Fill the gap')).toBe('Write an answer first.')
    expect(card('Fill the gap').getByRole('button', { name: 'Check' })).toBeTruthy()
  })

  test('grades writing exactly, on Enter too', () => {
    show()
    write('Fill the gap', 'häuser')
    fireEvent.keyDown(card('Fill the gap').getByRole('textbox'), { key: 'Enter' })
    expect(verdict('Fill the gap')).toBe('Not right. The answer is Häuser.')

    write('Listening', ' das Haus ')
    fireEvent.keyDown(card('Listening').getByRole('textbox'), { key: 'Enter' })
    expect(verdict('Listening')).toBe('Right. The answer is das Haus.')
  })

  test('checks a choice on Enter', () => {
    show()
    fireEvent.click(card('Article').getByRole('radio', { name: 'der' }))
    fireEvent.keyDown(card('Article').getByRole('radio', { name: 'der' }), { key: 'Enter' })

    expect(verdict('Article')).toBe('Not right. The answer is das.')
  })

  test('keeps the focus on its button, which offers to try again', () => {
    show()
    write('Fill the gap', 'Häuser')
    const button = card('Fill the gap').getByRole('button', { name: 'Check' })
    button.focus()
    fireEvent.click(button)

    expect(document.activeElement).toBe(button)
    expect(button.textContent).toBe('Try again')
    expect(card('Fill the gap').getByRole<HTMLInputElement>('textbox').readOnly).toBe(true)

    fireEvent.click(button)
    expect(document.activeElement).toBe(button)
    expect(verdict('Fill the gap')).toBe('')
    expect(card('Fill the gap').getByRole<HTMLInputElement>('textbox').value).toBe('')
  })

  test('keeps a checked choice as it was', () => {
    show()
    fireEvent.click(card('Article').getByRole('radio', { name: 'der' }))
    check('Article')
    fireEvent.click(card('Article').getByRole('radio', { name: 'das' }))

    expect(card('Article').getByRole<HTMLInputElement>('radio', { name: 'der' }).checked).toBe(true)
  })

  test('writes the German letters into the field', () => {
    show()
    write('Fill the gap', 'H')
    fireEvent.click(card('Fill the gap').getByRole('button', { name: 'ä' }))

    expect(card('Fill the gap').getByRole<HTMLInputElement>('textbox').value).toBe('Hä')
  })

  test('sums up once every question is checked', () => {
    show(questions.slice(0, 2))
    const region = screen.getByRole('region', { name: 'Practise this word' })
    fireEvent.click(card('Meaning').getByRole('radio', { name: 'house' }))
    check('Meaning')
    expect(region.textContent).not.toContain('of 2 right')

    fireEvent.click(card('Article').getByRole('radio', { name: 'der' }))
    check('Article')
    expect(region.textContent).toContain('1 of 2 right.')

    fireEvent.click(card('Article').getByRole('button', { name: 'Try again' }))
    expect(region.textContent).not.toContain('of 2 right')
  })

  test('gives nothing away before an answer: not the player, not the credit', () => {
    show()
    const listening = card('Listening')
    const audio = screen.getByRole('group', { name: 'Listening' }).querySelector('audio')!

    expect(audio.getAttribute('aria-label')).toBe('Recording of the word to write')
    expect(audio.getAttribute('preload')).toBe('none')
    expect(audio.hasAttribute('autoplay')).toBe(false)
    expect(listening.queryByRole('link', { name: /Wikimedia Commons/ })).toBeNull()
    for (const name of ['Article', 'Fill the gap', 'Listening']) {
      const attributes = [...screen.getByRole('group', { name }).querySelectorAll('*')].flatMap((element) =>
        [...element.attributes].filter(({ name }) => /^(title|aria-label|data-)/.test(name)).map(({ value }) => value),
      )
      expect(attributes.join(' ')).not.toMatch(/Häuser|Haus|\bdas\b/)
    }

    write('Listening', 'Haus')
    check('Listening')
    expect(card('Listening').getByRole('link', { name: /Wikimedia Commons/ })).toBeTruthy()
  })

  test("names the gap in the page's language, inside the German sentence", () => {
    show()

    expect(card('Fill the gap').getByRole('img', { name: 'gap' }).getAttribute('lang')).toBe('en')
  })

  test('sends nothing and stores nothing', () => {
    const fetched = vi.spyOn(globalThis, 'fetch')
    const stored = vi.spyOn(Storage.prototype, 'setItem')
    show()
    fireEvent.click(card('Article').getByRole('radio', { name: 'das' }))
    check('Article')

    expect(fetched).not.toHaveBeenCalled()
    expect(stored).not.toHaveBeenCalled()
  })

  describe('case questions', () => {
    const mann: WordQuizQuestion = {
      accepted: ['den Männern', 'den Mannen'],
      answer: 'den Männern / den Mannen',
      grammaticalCase: 'dative',
      noun: 'Mann',
      number: 'plural',
      type: 'case-form',
    }
    const warten: WordQuizQuestion = {
      answer: 'Akkusativ',
      german: 'warten auf',
      meaning: 'to wait (for)',
      of: 'phrase',
      options: ['Akkusativ', 'Dativ', 'Genitiv'],
      type: 'case',
    }

    test('takes any form of the table', () => {
      show([mann])
      expect(screen.getByRole('group', { name: 'Case' }).textContent).toContain(
        'Write Mann with its definite article (der, die, das) in the Dativ plural.',
      )
      write('Case', 'den Mannen')
      check('Case')
      expect(verdict('Case')).toBe('Right. The answer is den Männern / den Mannen.')
    })

    test('asks for the case of a phrase in its meaning', () => {
      show([warten])
      expect(screen.getByRole('group', { name: 'Case' }).textContent).toContain('In the meaning: to wait (for)')
      fireEvent.click(card('Case').getByRole('radio', { name: 'Dativ' }))
      check('Case')
      expect(verdict('Case')).toBe('Not right. The answer is Akkusativ.')
    })

    test('asks for the case of a preposition', () => {
      show([{ ...warten, german: 'während', meaning: null, of: 'preposition' }])
      expect(card('Case').getByRole('radiogroup', { name: 'Which case does während take as a preposition?' })).toBeTruthy()
    })
  })

  describe('sentence order', () => {
    const order: WordQuizQuestion = {
      answer: ['gehe', 'morgen', 'ins', 'Kino'],
      end: '.',
      start: 'Ich',
      translation: "I'm going to the cinema tomorrow.",
      type: 'order',
      words: ['Kino', 'morgen', 'gehe', 'ins'],
    }
    const word = (name: string) => card('Sentence order').getByRole('button', { name })
    const place = (...names: string[]) => names.forEach((name) => fireEvent.click(word(name)))
    const sentence = () => card('Sentence order').getByRole('group', { name: 'Your sentence' }).textContent

    test('starts with the first word and adds each chosen word', () => {
      show([order])
      expect(sentence()).toMatch(/^Ich/)
      place('gehe', 'ins')

      expect(sentence()).toContain('Ich gehe ins')
      expect(word('gehe').getAttribute('aria-pressed')).toBe('true')
      expect(word('Kino').getAttribute('aria-pressed')).toBe('false')
    })

    test('takes a placed word back and keeps the focus on it', () => {
      show([order])
      place('ins', 'gehe')
      word('ins').focus()
      place('ins')

      expect(sentence()).toContain('Ich gehe')
      expect(sentence()).not.toContain('ins')
      expect(document.activeElement).toBe(word('ins'))
    })

    test('asks for every word before it checks', () => {
      show([order])
      place('gehe')
      check('Sentence order')
      expect(verdict('Sentence order')).toBe('Place every word first.')
    })

    test("says right for the example's order", () => {
      show([order])
      place('gehe', 'morgen', 'ins', 'Kino')
      check('Sentence order')
      expect(verdict('Sentence order')).toBe('Right: Ich gehe morgen ins Kino.')
    })

    test('never calls another order wrong, and leaves it out of the sum', () => {
      show([questions[1], order])
      place('gehe', 'ins', 'Kino', 'morgen')
      check('Sentence order')
      expect(verdict('Sentence order')).toBe(
        "The example's order is: Ich gehe morgen ins Kino. Compare it with yours. German sometimes allows more than one order, so this one isn't counted.",
      )
      fireEvent.click(card('Article').getByRole('radio', { name: 'das' }))
      check('Article')
      expect(screen.getByRole('region', { name: 'Practise this word' }).textContent).toContain('1 of 1 right.')
    })

    test('has no sum when nothing counts', () => {
      show([order])
      place('ins', 'gehe', 'Kino', 'morgen')
      check('Sentence order')
      expect(screen.getByRole('region', { name: 'Practise this word' }).textContent).not.toContain('of 0')
    })

    test('two equal words can stand in for each other', () => {
      show([{ ...order, answer: ['ist', 'das', 'was', 'das'], words: ['das', 'das', 'was', 'ist'] }])
      fireEvent.click(word('ist'))
      const [first, second] = card('Sentence order').getAllByRole('button', { name: 'das' })
      fireEvent.click(second)
      fireEvent.click(word('was'))
      fireEvent.click(first)
      check('Sentence order')
      expect(verdict('Sentence order')).toBe('Right: Ich ist das was das.')
    })

    test('keeps the words once checked, and empties the sentence to try again', () => {
      show([order])
      place('gehe', 'morgen', 'ins', 'Kino')
      check('Sentence order')
      place('ins')
      expect(sentence()).toContain('Ich gehe morgen ins Kino.')

      fireEvent.click(card('Sentence order').getByRole('button', { name: 'Try again' }))
      expect(sentence()).not.toContain('gehe')
      expect(word('gehe').getAttribute('aria-pressed')).toBe('false')
    })
  })
})
