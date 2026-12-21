import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, within } from '@/test/render'
import bnMessages from '../../../../../messages/bn.json'
import enMessages from '../../../../../messages/en.json'
import { fixtureStudySource } from '../fixture'
import { LetterReader } from '../letter-reader'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
}))
vi.mock('../study-actions', () => ({ practisePhrase: vi.fn(async () => 'due'), setStudied: vi.fn(async () => 'studied') }))

const source = fixtureStudySource()
const click = (element: HTMLElement) => act(async () => { fireEvent.click(element) })
const type = (element: HTMLElement, value: string) => act(async () => { fireEvent.change(element, { target: { value } }) })
/** A shuffle without luck: the order is reversed, so a test knows where a sentence stands. */
const reverse = () => 0
const show = async (locale: 'bn' | 'en' = 'en', key = 'heizung') => {
  const view = (await source.letterView(key))!
  const letters = await source.letters()
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <LetterReader letters={letters} random={reverse} studied={false} view={view} />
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
  test('a variant is a button that cycles through the original and its options, and a reset puts everything back', async () => {
    await show()
    await mode('Variants')
    const first = () => screen.getByRole('button', { name: /^Deshalb ist es, option 1 of 3/ })
    expect(first()).toBeVisible()
    expect(screen.getAllByRole('button', { name: /Tap for another way to say it/ })).toHaveLength(2)

    await click(first())
    const second = screen.getByRole('button', { name: /^Darum ist es, option 2 of 3/ })
    // The sentence reads correctly with the option and the rest stands unchanged.
    expect(second.closest('[lang="de"]')?.textContent).toBe('Darum ist es in der Wohnung sehr kalt.')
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
    expect(place('Opening').getByText(opening)).toBeVisible()
    expect(pool().getAllByRole('button')).toHaveLength(7)
  })

  test('a placed sentence can be taken back, and goes back to the sentences to place', async () => {
    await show()
    await mode('Assemble')
    await put(p1a, 'Point 1')
    expect(place('Point 1').getByText(p1a)).toBeVisible()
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
    // What was not placed is listed with its place too.
    expect(screen.getByRole('status')).toHaveTextContent('2 of 8 sentences are right.')
    expect(pool().getAllByText(/Not placed\. It belongs in:/)).toHaveLength(5)

    await click(screen.getByRole('button', { name: 'Again' }))
    expect(pool().getAllByRole('button')).toHaveLength(8)
    expect(screen.queryByText('Right')).toBeNull()
    expect(screen.queryByRole('button', { name: /^Take back/ })).toBeNull()
  })

  test('a sentence placed after one that comes later in the letter is wrong in order, in the same place', async () => {
    await show()
    await mode('Assemble')
    await put(p1b, 'Point 1')
    await put(p1a, 'Point 1')
    await click(screen.getByRole('button', { name: 'Check' }))
    expect(place('Point 1').getByText(/Right place, wrong order/)).toBeVisible()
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
  const draftKey = 'study-draft:heizung'

  test('shows the four points as a checklist, a word count that counts like letter practice, and a text box', async () => {
    await show()
    await mode('Write')
    const checklist = screen.getByRole('group', { name: 'Points to cover' })
    expect(within(checklist).getAllByRole('checkbox').map((each) => each.parentElement?.textContent)).toEqual([
      'Beschreiben Sie das Problem.',
      'Sagen Sie, seit wann es so ist.',
      'Fragen Sie nach einem Termin für die Reparatur.',
      'Sagen Sie, bis wann Sie eine Antwort brauchen.',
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
    expect(screen.getByText(/stays on this device only/)).toBeVisible()

    // Another letter has its own draft.
    expect(localStorage.getItem('study-draft:kurs')).toBeNull()

    await click(screen.getByRole('button', { name: 'Clear my text' }))
    expect(box()).toHaveValue('')
    expect(localStorage.getItem(draftKey)).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent('Your text is cleared.')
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
    expect(screen.getByRole('link', { name: 'Letter practice' })).toHaveAttribute('href', '/exam/practise')
  })

  test('survives a device without storage', async () => {
    const broken = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full') })
    await show()
    await mode('Write')
    await type(box(), 'Hallo')
    expect(screen.getByText('1 word')).toBeVisible()
    broken.mockRestore()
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
