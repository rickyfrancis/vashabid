import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, within } from '@/test/render'
import bnMessages from '../../../../../messages/bn.json'
import enMessages from '../../../../../messages/en.json'
import { fixtureLetters, fixtureStudySource } from '../fixture'
import { LetterReader } from '../letter-reader'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
}))
// Its own tests are in ../check: here nothing has been checked, and AI is not available.
vi.mock('../check/requests', () => ({ readChecks: vi.fn(async () => ({ attempts: [], offer: { kind: 'unavailable' } })) }))
vi.mock('../study-actions', () => ({ practisePhrase: vi.fn(async () => 'due'), setStudied: vi.fn(async () => 'studied') }))

const source = fixtureStudySource()
const click = (element: HTMLElement) => act(async () => { fireEvent.click(element) })
const type = (element: HTMLElement, value: string) => act(async () => { fireEvent.change(element, { target: { value } }) })
/** A shuffle without luck: the first sentence goes to the end, so a test knows where a sentence stands. */
const reverse = () => 0
const show = async (locale: 'bn' | 'en' = 'en', key = 'heizung', account = 7, from = source) => {
  const view = (await from.letterView(key))!
  const letters = await from.letters()
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <LetterReader account={account} letters={letters} random={reverse} studied={false} view={view} />
    </NextIntlClientProvider>,
  )
}
const mode = (name: string) => click(screen.getByRole('radio', { name }))

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  delete document.documentElement.dataset.studyView
  localStorage.clear()
})

describe('the mode switch (#196)', () => {
  test('opens in Read; the other modes replace the letter and Read brings it back', async () => {
    await show()
    const switcher = screen.getByRole('radiogroup', { name: 'How to study' })
    expect(within(switcher).getAllByRole('radio').map((radio) => radio.parentElement?.textContent)).toEqual(['Read', 'Variants', 'Assemble', 'Write'])
    expect(screen.getByRole('radio', { name: 'Read' })).toBeChecked()
    expect(screen.getByRole('article', { name: 'The letter' })).toBeVisible()

    await mode('Variants')
    expect(screen.queryByRole('article', { name: 'The letter' })).toBeNull()
    await mode('Read')
    expect(screen.getByRole('article', { name: 'The letter' })).toBeVisible()
  })
})

describe('variants', () => {
  const withGreetings = () => {
    const [heating] = fixtureLetters
    return fixtureStudySource([{
      ...heating,
      greeting: { ...heating.greeting, german: 'Sehr geehrte Damen und Herren,', variants: [{ options: ['Guten Tag,', 'Hallo,'], text: 'Sehr geehrte Damen und Herren,' }] },
      signOff: { ...heating.signOff, variants: [{ options: ['Freundliche Grüße', 'Viele Grüße'], text: 'Mit freundlichen Grüßen' }] },
    }])
  }

  test('also in the greeting and the sign-off', async () => {
    await show('en', 'heizung', 7, withGreetings())
    await mode('Variants')
    await click(screen.getByRole('button', { name: /^Sehr geehrte Damen und Herren,, option 1 of 3/ }))
    expect(screen.getByRole('button', { name: /^Guten Tag,, option 2 of 3/ })).toBeVisible()
    await click(screen.getByRole('button', { name: /^Mit freundlichen Grüßen, option 1 of 3/ }))
    expect(screen.getByRole('button', { name: /^Freundliche Grüße, option 2 of 3/ })).toBeVisible()
  })

  test('the hint of a variant is in the language of the interface, the text in German', async () => {
    await show('bn')
    await mode('ভিন্ন রূপ')
    const button = screen.getAllByRole('button', { name: /^Deshalb ist es/ })[0]
    expect(button.querySelector('[lang="de"]')).toHaveTextContent('Deshalb ist es')
    expect(button.querySelector('[lang="bn"]')).toHaveTextContent('অন্যভাবে বলতে ট্যাপ করুন')
  })

  test('Reset says that everything is back', async () => {
    await show()
    await mode('Variants')
    await click(screen.getByRole('button', { name: 'Reset all sentences' }))
    expect(screen.getByRole('status')).toHaveTextContent('Every sentence is back as it was.')
  })

  test('a variant is a button that cycles through the original and its options, and a reset puts everything back', async () => {
    await show()
    await mode('Variants')
    const first = () => screen.getByRole('button', { name: /^Deshalb ist es, option 1 of 3/ })
    expect(first()).toBeVisible()
    expect(screen.getAllByRole('button', { name: /Tap for another way to say it/ })).toHaveLength(2)

    await click(first())
    const second = screen.getByRole('button', { name: /^Darum ist es, option 2 of 3/ })
    // The sentence reads correctly with the option and the rest stands unchanged.
    expect(second.firstElementChild).toHaveTextContent('Darum ist es')
    expect(second.firstElementChild).toHaveAttribute('lang', 'de')
    expect(screen.getByRole('status')).toHaveTextContent('Darum ist es in der Wohnung sehr kalt.')

    await click(second)
    expect(screen.getByRole('button', { name: /^Aus diesem Grund ist es, option 3 of 3/ })).toBeVisible()
    await click(screen.getByRole('button', { name: /^Aus diesem Grund ist es/ }))
    expect(first()).toBeVisible()

    await click(first())
    await click(screen.getByRole('button', { name: /^bis Freitag, option 1 of 2/ }))
    await click(screen.getByRole('button', { name: 'Reset all sentences' }))
    expect(first()).toBeVisible()
    expect(screen.getByRole('button', { name: /^bis Freitag, option 1 of 2/ })).toBeVisible()
  })

  test('shows the letter point by point, with the sentences without a variant as plain text', async () => {
    await show()
    await mode('Variants')
    expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual([
      'Greeting and opening',
      'Point 1 · Beschreiben Sie das Problem.',
      'Point 2 · Sagen Sie, seit wann es so ist.',
      'Point 3 · Fragen Sie nach einem Termin für die Reparatur.',
      'Point 4 · Sagen Sie, bis wann Sie eine Antwort brauchen.',
      'Closing',
    ])
    expect(within(screen.getByRole('region', { name: 'Variants' })).getByText('Das Problem besteht schon seit drei Tagen.')).toBeVisible()
  })
})

describe('assemble', () => {
  const pool = () => within(screen.getByRole('list', { name: 'Sentences to place' }))
  const place = (name: string) => within(screen.getByRole('group', { name }))
  const put = async (sentence: string, where: string) => {
    await click(pool().getByRole('button', { name: sentence }))
    await click(screen.getByRole('button', { name: `Place here: ${where}` }))
  }
  const opening = 'ich schreibe Ihnen, weil die Heizung in meiner Wohnung nicht funktioniert.'
  const p1a = 'Die Heizung bleibt kalt, obwohl ich sie ganz aufgedreht habe.'
  const p1b = 'Deshalb ist es in der Wohnung sehr kalt.'

  test('lists the shuffled sentences; a tapped sentence is selected and said so, and goes where its place is tapped', async () => {
    await show()
    await mode('Assemble')
    expect(pool().getAllByRole('button').map((button) => button.textContent)).toHaveLength(8)
    expect(pool().getAllByRole('button')[0]).toHaveTextContent(p1a)
    // Nothing to place while nothing is selected.
    expect(screen.getByRole('button', { name: 'Place here: Opening' })).toBeDisabled()

    await click(pool().getByRole('button', { name: opening }))
    expect(pool().getByRole('button', { name: opening })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('status')).toHaveTextContent(`Selected: ${opening}`)

    await click(screen.getByRole('button', { name: 'Place here: Opening' }))
    expect(screen.getByRole('status')).toHaveTextContent(`Placed in Opening: ${opening}`)
    expect(pool().queryByRole('button', { name: opening })).toBeNull()
    expect(place('Opening').getAllByText(opening)[0]).toBeVisible()
    expect(pool().getAllByRole('button')).toHaveLength(7)
  })

  test('a placed sentence can be taken back, and goes back to the sentences to place', async () => {
    await show()
    await mode('Assemble')
    await put(p1a, 'Point 1')
    expect(place('Point 1').getAllByText(p1a)[0]).toBeVisible()
    await click(screen.getByRole('button', { name: `Take back: ${p1a}` }))
    expect(screen.getByRole('status')).toHaveTextContent(`Taken back: ${p1a}`)
    expect(pool().getByRole('button', { name: p1a })).toBeVisible()
    expect(screen.queryByRole('button', { name: `Take back: ${p1a}` })).toBeNull()
  })

  test('Check marks every sentence right or wrong in words, with the right place of the wrong ones; Again shuffles anew', async () => {
    await show()
    await mode('Assemble')
    await put(p1a, 'Point 1')
    await put(p1b, 'Point 2')
    await put(opening, 'Opening')
    await click(screen.getByRole('button', { name: 'Check' }))

    expect(place('Point 1').getByText('Right')).toBeVisible()
    expect(place('Opening').getByText('Right')).toBeVisible()
    expect(place('Point 2').getByText('Wrong')).toBeVisible()
    expect(place('Point 2').getByText(/It belongs in: Point 1/)).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent('2 of 3 placed sentences are right. 5 sentences are still to place.')
    // What is not placed is not judged, and its place is not given away.
    expect(pool().queryByText('Wrong')).toBeNull()
    expect(pool().queryByText(/It belongs in/)).toBeNull()

    await click(screen.getByRole('button', { name: 'Again' }))
    expect(pool().getAllByRole('button')).toHaveLength(8)
    expect(screen.queryByText('Right')).toBeNull()
    expect(screen.queryByRole('button', { name: /^Take back/ })).toBeNull()
  })

  test('says "sentence is" for one placed sentence and "sentences are" for more', async () => {
    await show()
    await mode('Assemble')
    await put(p1a, 'Point 1')
    await click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByRole('status')).toHaveTextContent('1 of 1 placed sentence is right. 7 sentences are still to place.')
  })

  test('a sentence placed after one that comes later in the letter is wrong in order, in the same place', async () => {
    await show()
    await mode('Assemble')
    await put(p1b, 'Point 1')
    await put(p1a, 'Point 1')
    await click(screen.getByRole('button', { name: 'Check' }))
    expect(place('Point 1').getByText(/Right place, wrong order\. It is sentence 1 of 2 in Point 1\./)).toBeVisible()
  })

  test('after a placement the focus goes to the next sentence in the pool, or to Check when none is left; after a take back to that sentence', async () => {
    await show()
    await mode('Assemble')
    const before = pool().getAllByRole('button').map((button) => button.textContent)
    await put(before[0]!, 'Point 1')
    expect(document.activeElement).toBe(pool().getByRole('button', { name: before[1]! }))
    await click(screen.getByRole('button', { name: `Take back: ${before[0]}` }))
    expect(document.activeElement).toBe(pool().getByRole('button', { name: before[0]! }))
    for (const sentence of pool().getAllByRole('button').map((button) => button.textContent)) await put(sentence!, 'Closing')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Check' }))
  })

  test('says what was selected and placed with the German in German, and says something after Again', async () => {
    await show('bn')
    await mode('সাজান')
    const sentence = within(screen.getByRole('list', { name: 'বসানোর বাক্য' })).getAllByRole('button')[0]
    await click(sentence)
    expect(screen.getByRole('status').querySelector('[lang="de"]')).toHaveTextContent(sentence.textContent!)
    expect(screen.getByRole('status')).toHaveTextContent('বাছা হয়েছে')
    await click(screen.getByRole('button', { name: 'আবার' }))
    expect(screen.getByRole('status').textContent).not.toBe('')
  })

  test('a placed sentence is taken back by a button that names it in German', async () => {
    await show()
    await mode('Assemble')
    await put(p1a, 'Point 1')
    const back = screen.getByRole('button', { name: `Take back: ${p1a}` })
    expect(back.querySelector('[lang="de"]')).toHaveTextContent(p1a)
  })

  test('works by keyboard: the sentences and places are buttons in the tab order', async () => {
    await show()
    await mode('Assemble')
    const buttons = [...pool().getAllByRole('button'), screen.getByRole('button', { name: 'Place here: Opening' })]
    for (const button of buttons) expect(button.tabIndex).toBeGreaterThanOrEqual(0)
    expect(pool().getAllByRole('button')[0].tagName).toBe('BUTTON')
  })
})

describe('write', () => {
  const box = () => screen.getByRole('textbox', { name: 'Your letter' })
  const draftKey = 'study-draft:7:heizung'

  test('shows the four points as a checklist, a word count that counts like letter practice, and a text box', async () => {
    await show()
    await mode('Write')
    const checklist = screen.getByRole('group', { name: 'Points to cover' })
    expect(within(checklist).getAllByRole('checkbox').map((each) => each.parentElement?.textContent)).toEqual([
      '1Beschreiben Sie das Problem.',
      '2Sagen Sie, seit wann es so ist.',
      '3Fragen Sie nach einem Termin für die Reparatur.',
      '4Sagen Sie, bis wann Sie eine Antwort brauchen.',
    ])
    await click(within(checklist).getAllByRole('checkbox')[1])
    expect(within(checklist).getAllByRole('checkbox')[1]).toBeChecked()

    expect(screen.getByText('0 words')).toBeVisible()
    await type(box(), "Guten Tag, ich schreibe Ihnen: E-Mail geht's 3,5 Uhr")
    expect(screen.getByText('9 words')).toBeVisible()
  })

  test('keeps the text and the ticks on this device per letter until it is cleared', async () => {
    const { unmount } = await show()
    await mode('Write')
    await type(box(), 'Sehr geehrte Damen und Herren')
    await click(within(screen.getByRole('group', { name: 'Points to cover' })).getAllByRole('checkbox')[0])
    expect(JSON.parse(localStorage.getItem(draftKey)!)).toEqual({ text: 'Sehr geehrte Damen und Herren', ticks: [true, false, false, false] })
    unmount()

    await show()
    await mode('Write')
    expect(box()).toHaveValue('Sehr geehrte Damen und Herren')
    expect(within(screen.getByRole('group', { name: 'Points to cover' })).getAllByRole('checkbox')[0]).toBeChecked()
    expect(screen.getByText('5 words')).toBeVisible()
    expect(screen.getByText(/stays on this device\. It is only sent when you have it checked/)).toBeVisible()

    // Another letter has its own draft.
    expect(localStorage.getItem('study-draft:7:kurs')).toBeNull()

    await click(screen.getByRole('button', { name: 'Clear my text' }))
    expect(box()).toHaveValue('')
    expect(localStorage.getItem(draftKey)).toBeNull()
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('Your text is cleared.')
  })

  test('shows a text kept before the study pages moved (#206): its name is the account and the letter, no address', async () => {
    localStorage.setItem(draftKey, JSON.stringify({ text: 'Guten Tag', ticks: [false, true, false, false] }))
    await show()
    await mode('Write')
    expect(box()).toHaveValue('Guten Tag')
  })

  test('Compare puts the learner’s text beside the letter point by point; Hide takes it away', async () => {
    await show()
    await mode('Write')
    expect(screen.getByRole('button', { name: 'Compare' })).toBeDisabled()
    await type(box(), 'Meine Heizung ist kaputt.')
    await click(screen.getByRole('button', { name: 'Compare' }))
    const comparison = screen.getByRole('group', { name: 'Compare' })
    expect(within(comparison).getByText('Meine Heizung ist kaputt.')).toBeVisible()
    const model = within(comparison).getByRole('region', { name: 'The study letter' })
    expect(model.querySelectorAll('h3')).toHaveLength(6)
    expect(within(model).getByText('Das Problem besteht schon seit drei Tagen.')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Hide comparison' })).toHaveAttribute('aria-expanded', 'true')
    await click(screen.getByRole('button', { name: 'Hide comparison' }))
    expect(screen.queryByRole('group', { name: 'Compare' })).toBeNull()
  })

  test('links to letter practice for a grade', async () => {
    await show()
    await mode('Write')
    expect(screen.getByRole('link', { name: 'Letter practice' })).toHaveAttribute('href', '/exams/dtz-b1/practise')
  })

  test('another account on the same device does not see the draft', async () => {
    const { unmount } = await show('en', 'heizung', 7)
    await mode('Write')
    await type(box(), 'Mein Text')
    unmount()
    await show('en', 'heizung', 8)
    await mode('Write')
    expect(box()).toHaveValue('')
  })

  test('holds the text while the mode is left, and says so when the device will not keep it', async () => {
    const broken = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full') })
    await show()
    await mode('Write')
    expect(screen.queryByText(/would not keep your text/)).toBeNull()
    await type(box(), 'Hallo')
    expect(screen.getByText(/would not keep your text/)).toBeVisible()
    await mode('Read')
    await mode('Write')
    expect(box()).toHaveValue('Hallo')
    broken.mockRestore()
  })

  test('Clear offers Undo until the next edit: it is announced, and Undo puts the focus in the box and says the text is back', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      await show()
      await mode('Write')
      await type(box(), 'Sehr geehrte Damen')
      await click(screen.getByRole('button', { name: 'Clear my text' }))
      expect(box()).toHaveValue('')
      expect(screen.getAllByRole('status')[0]).toHaveTextContent('Your text is cleared. You can undo this.')
      await act(async () => { vi.advanceTimersByTime(120_000) })
      await click(screen.getByRole('button', { name: 'Undo' }))
      expect(box()).toHaveValue('Sehr geehrte Damen')
      expect(JSON.parse(localStorage.getItem(draftKey)!).text).toBe('Sehr geehrte Damen')
      expect(document.activeElement).toBe(box())
      expect(screen.getAllByRole('status')[0]).toHaveTextContent('Your text is back.')

      await click(screen.getByRole('button', { name: 'Clear my text' }))
      await type(box(), 'Neu')
      expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  test('the comparison stays closed when the learner starts again after emptying the box', async () => {
    await show()
    await mode('Write')
    await type(box(), 'Hallo')
    await click(screen.getByRole('button', { name: 'Compare' }))
    await type(box(), '')
    await type(box(), 'H')
    expect(screen.queryByRole('group', { name: 'Compare' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Compare' })).toHaveAttribute('aria-expanded', 'false')
  })

  test('reads the device when Write opens, and follows another tab', async () => {
    await show()
    localStorage.setItem(draftKey, JSON.stringify({ text: 'Aus dem anderen Tab', ticks: [false, false, false, false] }))
    await mode('Write')
    expect(box()).toHaveValue('Aus dem anderen Tab')
    localStorage.setItem(draftKey, JSON.stringify({ text: 'Noch neuer', ticks: [false, false, false, false] }))
    await act(async () => { window.dispatchEvent(new StorageEvent('storage', { key: draftKey })) })
    expect(box()).toHaveValue('Noch neuer')
  })

  test('the notice that the device will not keep the text is announced', async () => {
    const broken = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full') })
    await show()
    await mode('Write')
    await type(box(), 'Hallo')
    expect(screen.getByText(/would not keep your text/).closest('[role="status"]')).not.toBeNull()
    broken.mockRestore()
  })

  test('the comparison closes when the text is emptied', async () => {
    await show()
    await mode('Write')
    await type(box(), 'Hallo')
    await click(screen.getByRole('button', { name: 'Compare' }))
    await type(box(), '')
    expect(screen.queryByRole('group', { name: 'Compare' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Compare' })).toBeDisabled()
  })

  test('the box turns spell check and autocorrect off, like letter practice', async () => {
    await show()
    await mode('Write')
    expect(box()).toHaveAttribute('spellcheck', 'false')
    expect(box()).toHaveAttribute('autocorrect', 'off')
    expect(box()).toHaveAttribute('lang', 'de')
  })
})

describe('in Bangla', () => {
  test('every mode has its texts, none in English', async () => {
    await show('bn')
    expect(screen.getByRole('radiogroup', { name: 'কীভাবে অনুশীলন করবেন' })).toBeVisible()
    for (const name of ['ভিন্ন রূপ', 'সাজান', 'লিখুন']) {
      await mode(name)
      expect(screen.getByRole('region', { name })).toBeVisible()
    }
    expect(screen.getByRole('button', { name: 'তুলনা করুন' })).toBeVisible()
  })
})

describe('the privacy text', () => {
  test('names the kept draft and how to clear it, in English and in Bangla', () => {
    expect(enMessages.Privacy.cookies.remain).toMatch(/Write mode of a study letter/)
    expect(enMessages.Privacy.cookies.remain).toContain(enMessages.ExamStudy.writeClear)
    expect(bnMessages.Privacy.cookies.remain).toContain(bnMessages.ExamStudy.writeClear)
    expect(bnMessages.Privacy.cookies.remain).toContain('লিখুন')
  })
})

describe('the full letter view (#196, round 1)', () => {
  /** jsdom loads no style sheet: the classes that the full view hides are read from the sheet itself. */
  const hiddenInFullView = () => {
    const css = readFileSync(join(__dirname, '../../../../styles/study.css'), 'utf8')
    return [...css.matchAll(/html\[data-study-view="full"\]\s+(\.[\w-]+)\s*(?=[,{])/g)].map((match) => match[1].slice(1))
  }

  test('no heading or text of a mode carries a class that the full view hides', async () => {
    const hidden = hiddenInFullView()
    expect(hidden).toContain('study-block-head')
    for (const [name, label] of [['Variants', 'Variants'], ['Assemble', 'Assemble'], ['Write', 'Write']]) {
      const { unmount } = await show()
      await mode(name)
      const panel = screen.getByRole('region', { name: label })
      if (name === 'Write') {
        await type(screen.getByRole('textbox', { name: 'Your letter' }), 'Hallo')
        await click(screen.getByRole('button', { name: 'Compare' }))
      }
      for (const className of hidden) expect(panel.querySelector(`.${className}`), `${name}: .${className}`).toBeNull()
      unmount()
    }
  })
})

describe('the section colours in the modes (#205)', () => {
  /** The section an element takes its colour from; `undefined` for what has none. */
  const section = (element: Element) => element.closest('[data-section]')?.getAttribute('data-section') ?? undefined
  const headings = (name: string) => within(screen.getByRole('region', { name })).getAllByRole('heading', { level: 3 })
  const p1a = 'Die Heizung bleibt kalt, obwohl ich sie ganz aufgedreht habe.'

  test('Assemble: every place has its colour, and a sentence only once it is placed, right or wrong', async () => {
    await show()
    await mode('Assemble')
    const pool = screen.getByRole('list', { name: 'Sentences to place' })
    const names = ['Opening', 'Point 1', 'Point 2', 'Point 3', 'Point 4', 'Closing']
    const places = names.map((name) => screen.getByRole('group', { name }))
    expect(places.map(section)).toEqual(['1', '2', '3', '4', '5', '6'])
    places.forEach((place, index) => expect(within(place).getByText(names[index])).toHaveClass('study-point-chip'))
    // A colour on a sentence still to place would give its place away.
    expect(pool.querySelector('[data-section]')).toBeNull()
    expect(section(pool)).toBeUndefined()

    // A sentence of point 1, put under point 3: it takes the colour of where it was put.
    await click(within(pool).getByRole('button', { name: p1a }))
    expect(section(within(pool).getByRole('button', { name: p1a }))).toBeUndefined()
    await click(screen.getByRole('button', { name: 'Place here: Point 3' }))
    const placed = () => within(screen.getByRole('group', { name: 'Point 3' })).getByRole('listitem')
    expect(section(placed())).toBe('4')

    await click(screen.getByRole('button', { name: 'Check' }))
    expect(section(placed())).toBe('4')
    // Right and wrong are said by an icon and a word, never by the section's colour.
    expect(within(placed()).getByText('Wrong').querySelector('svg')).not.toBeNull()
    await click(within(placed()).getByRole('button', { name: /^Take back/ }))
    expect(section(within(pool).getByRole('button', { name: p1a }))).toBeUndefined()

    await click(within(pool).getByRole('button', { name: p1a }))
    await click(screen.getByRole('button', { name: 'Place here: Point 1' }))
    await click(screen.getByRole('button', { name: 'Check' }))
    expect(within(screen.getByRole('group', { name: 'Point 1' })).getByText('Right').querySelector('svg')).not.toBeNull()
  })

  test('Variants: every block has its colour, and each point its label', async () => {
    await show()
    await mode('Variants')
    expect(headings('Variants').map(section)).toEqual(['1', '2', '3', '4', '5', '6'])
    expect(within(headings('Variants')[2]).getByText('Point 2')).toHaveClass('study-point-chip')
  })

  test("Write: the task's points keep their colours; Compare colours the study letter and leaves the learner's text plain", async () => {
    await show()
    await mode('Write')
    const checks = within(screen.getByRole('group', { name: 'Points to cover' })).getAllByRole('checkbox')
    const labels = checks.map((check) => check.closest('label')!.querySelector('[data-section]'))
    expect(labels.map((label) => label?.getAttribute('data-section'))).toEqual(['2', '3', '4', '5'])
    expect(labels.map((label) => label?.querySelector('.study-mark')?.textContent)).toEqual(['1', '2', '3', '4'])
    // The number is not part of the checkbox's name.
    expect(screen.getByRole('checkbox', { name: 'Beschreiben Sie das Problem.' })).toBeInTheDocument()

    await type(screen.getByRole('textbox', { name: 'Your letter' }), 'Hallo')
    await click(screen.getByRole('button', { name: 'Compare' }))
    expect(headings('The study letter').map(section)).toEqual(['1', '2', '3', '4', '5', '6'])
    const yours = screen.getByRole('region', { name: 'Your text' })
    expect(yours.querySelector('[data-section]')).toBeNull()
    expect(section(yours)).toBeUndefined()
  })
})

describe('round 1 of the review (#205)', () => {
  test('Assemble: nothing in the sentences to place names a sentence, and the focus still finds them', async () => {
    const view = (await source.letterView('heizung'))!
    const ids = [...view.letter.opening, ...view.letter.sections.flatMap((section) => section.sentences), ...view.letter.closing].map(({ id }) => id)
    await show()
    await mode('Assemble')
    const pool = screen.getByRole('list', { name: 'Sentences to place' })
    const values = () => [pool, ...pool.querySelectorAll('*')].flatMap((element) => [...element.attributes].map(({ value }) => value))
    for (const id of ids) expect(values().filter((value) => new RegExp(`(^|[^a-z0-9])${id}($|[^a-z0-9])`, 'i').test(value)), id).toEqual([])
    const sentences = () => within(pool).getAllByRole('button')
    const first = sentences()[0].textContent!
    const second = sentences()[1].textContent!
    await click(sentences()[0])
    await click(screen.getByRole('button', { name: 'Place here: Point 1' }))
    expect(document.activeElement).toHaveTextContent(second)
    await click(screen.getByRole('button', { name: `Take back: ${first}` }))
    expect(document.activeElement).toHaveTextContent(first)
  })

  test('Variants and Compare head all six sections with a chip', async () => {
    const chips = (name: string) => within(screen.getByRole('region', { name })).getAllByRole('heading', { level: 3 }).map((heading) => heading.querySelector('.study-point-chip')?.textContent)
    const six = ['Greeting and opening', 'Point 1', 'Point 2', 'Point 3', 'Point 4', 'Closing']
    await show()
    await mode('Variants')
    expect(chips('Variants')).toEqual(six)
    await mode('Write')
    await type(screen.getByRole('textbox', { name: 'Your letter' }), 'Hallo')
    await click(screen.getByRole('button', { name: 'Compare' }))
    expect(chips('The study letter')).toEqual(six)
  })

  test('a variant is inline text that Enter and Space turn', async () => {
    await show()
    await mode('Variants')
    const variant = () => screen.getByRole('button', { name: /^(Deshalb|Darum|Aus diesem Grund) ist es/ })
    expect(variant().tagName).toBe('SPAN')
    expect(variant()).toHaveAttribute('tabindex', '0')
    await act(async () => { fireEvent.keyDown(variant(), { key: 'Enter' }) })
    expect(variant()).toHaveTextContent('option 2 of 3')
    await act(async () => { fireEvent.keyDown(variant(), { key: ' ' }) })
    expect(variant()).toHaveTextContent('option 3 of 3')
  })
})
