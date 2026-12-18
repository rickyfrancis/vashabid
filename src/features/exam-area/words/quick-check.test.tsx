import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, within } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import { QuickCheck } from './quick-check'

const { actions } = vi.hoisted(() => ({
  actions: { finishQuickCheck: vi.fn(), nextQuickCheckGroup: vi.fn(), quickCheckQuestions: vi.fn(), setExamPath: vi.fn() },
}))
vi.mock('./actions', () => actions)
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const group = {
  next: 2,
  words: [
    { headword: 'die Miete', id: 1 },
    { headword: 'wohnen', id: 2 },
    { headword: 'der Vermieter', id: 3 },
  ],
}

const show = (locale: 'bn' | 'en' = 'en') =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <QuickCheck from="wohnen" group={group} />
    </NextIntlClientProvider>,
  )

// jsdom scrolls nowhere.
HTMLElement.prototype.scrollIntoView = () => {}

beforeEach(() => {
  for (const action of Object.values(actions)) action.mockReset()
})

describe('the quick check (#145)', () => {
  test('each word is a checkbox named by the German word, which can be ticked and unticked before going on', () => {
    show()
    const words = within(screen.getByRole('group', { name: 'Tick the words you already know' }))
    const miete = words.getByRole('checkbox', { name: 'die Miete' })
    expect(miete.closest('[lang="de"]') ?? miete.parentElement?.querySelector('[lang="de"]')).not.toBeNull()

    fireEvent.click(miete)
    fireEvent.click(words.getByRole('checkbox', { name: 'wohnen' }))
    fireEvent.click(miete)

    expect(miete).not.toBeChecked()
    expect(words.getByRole('checkbox', { name: 'wohnen' })).toBeChecked()
    expect(actions.quickCheckQuestions).not.toHaveBeenCalled()
  })

  test('asks the ticked words, takes back the tick of a wrong answer and announces the count', async () => {
    actions.quickCheckQuestions.mockResolvedValue({
      kind: 'questions',
      questions: [
        { headword: 'die Miete', options: ['rent', 'key', 'floor'], wordId: 1 },
        { headword: 'wohnen', options: ['to pay', 'to live', 'to move'], wordId: 2 },
      ],
    })
    actions.finishQuickCheck.mockResolvedValue({ kind: 'done', outcome: { known: 2, takenBack: [{ headword: 'wohnen', id: 2 }] } })
    show()
    for (const name of ['die Miete', 'wohnen', 'der Vermieter']) fireEvent.click(screen.getByRole('checkbox', { name }))

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Go on' })))
    expect(actions.quickCheckQuestions).toHaveBeenCalledWith([1, 2, 3])
    expect(screen.getByRole('heading', { name: /Question 1 of 2/ })).toHaveFocus()
    expect(screen.getByText('die Miete', { selector: '[lang="de"]' })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'rent' }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'to pay' })))

    expect(actions.finishQuickCheck).toHaveBeenCalledWith({
      answers: [
        { choice: 'rent', wordId: 1 },
        { choice: 'to pay', wordId: 2 },
      ],
      ticked: [1, 2, 3],
    })
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('2 words are now known words.')
    expect(status).toHaveTextContent('Not quite: the tick on wohnen was taken back.')
    expect(within(status).getByText('wohnen')).toHaveAttribute('lang', 'de')
  })

  test('goes on to the next group, and with nothing ticked asks nothing', async () => {
    actions.finishQuickCheck.mockResolvedValue({ kind: 'done', outcome: { known: 0, takenBack: [] } })
    actions.nextQuickCheckGroup.mockResolvedValue({ group: { next: null, words: [{ headword: 'der Schlüssel', id: 9 }] }, kind: 'group' })
    show()

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Go on' })))
    expect(actions.quickCheckQuestions).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('No word became a known word.')

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Next 20 words' })))
    expect(actions.nextQuickCheckGroup).toHaveBeenCalledWith('wohnen', 2)
    expect(screen.getByRole('checkbox', { name: 'der Schlüssel' })).toBeVisible()
  })

  test('a failed request keeps the ticks and can be sent again', async () => {
    actions.quickCheckQuestions.mockResolvedValueOnce({ kind: 'error' }).mockResolvedValueOnce({ kind: 'questions', questions: [] })
    actions.finishQuickCheck.mockResolvedValue({ kind: 'done', outcome: { known: 1, takenBack: [] } })
    show()
    fireEvent.click(screen.getByRole('checkbox', { name: 'wohnen' }))

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Go on' })))
    expect(screen.getByRole('alert')).toHaveTextContent('That did not work. Your ticks are still here: please try again.')
    expect(screen.getByRole('checkbox', { name: 'wohnen' })).toBeChecked()

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Go on' })))
    expect(actions.finishQuickCheck).toHaveBeenCalledWith({ answers: [], ticked: [2] })
    expect(screen.getByRole('status')).toHaveTextContent('1 word is now a known word.')
  })

  test('speaks Bangla in the interface, German words stay German', () => {
    show('bn')
    expect(screen.getByRole('checkbox', { name: 'die Miete' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'এগিয়ে যান' })).toBeVisible()
  })
})
