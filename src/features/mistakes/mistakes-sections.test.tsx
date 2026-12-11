import { NextIntlClientProvider } from 'next-intl'
import type { ReactNode } from 'react'
import { describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { render, screen, within } from '@/test/render'
import { TopicTraps } from './topic-traps'
import type { TopicTrapsViewModel, WordConfusablesViewModel } from './types'
import { WordConfusables } from './word-confusables'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

function renderIn(children: ReactNode, locale: 'bn' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      {children}
    </NextIntlClientProvider>,
  )
}

const part = (text: string, marked = false) => ({ marked, text })

const traps: TopicTrapsViewModel = {
  learnerErrors: [
    {
      examples: [
        {
          corrected: 'Ich habe zwei Brüder.',
          errorType: 'Wrong ending',
          learner: [part('Ich habe zwei '), part('Bruder', true), part('.')],
          per100Words: 6.19,
        },
      ],
      level: 'A1',
    },
    {
      examples: [
        {
          corrected: 'Es gibt viele Grünanlagen.',
          errorType: 'Wrong ending',
          learner: [part('Es gibt viele '), part('Grünanlage', true), part('.')],
          per100Words: 2.06,
        },
      ],
      level: 'B2',
    },
  ],
  mistakes: [
    {
      correct: 'Ich finde den Tisch schön. Er ist neu.',
      correction: 'Er',
      englishMessage: "er, sie, es follow the noun's grammatical gender.",
      id: 1,
      wrong: [part('Ich finde den Tisch schön. '), part('Es', true), part(' ist neu.')],
    },
  ],
}

describe('TopicTraps', () => {
  test('lists the common mistakes: the wrong part marked visibly and for screen readers, the correction and English message', () => {
    renderIn(<TopicTraps traps={traps} />)

    const section = screen.getByRole('region', { name: 'Common mistakes' })
    const items = within(section).getAllByRole('listitem')
    expect(items).toHaveLength(1)
    const wrong = within(items[0]).getByTestId('mistake-wrong')
    expect(wrong).toHaveAttribute('lang', 'de')
    expect(wrong).toHaveTextContent('Ich finde den Tisch schön. wrong: Es ist neu.')
    // Not only colour: the marked part is underlined (a wavy line), struck through in no way, and named.
    const marked = within(wrong).getByText('Es')
    expect(marked.closest('mark')).toHaveClass('underline', 'decoration-wavy')
    expect(within(items[0]).getByTestId('mistake-correction')).toHaveTextContent('Er')
    expect(within(items[0]).getByTestId('mistake-correction')).toHaveAttribute('lang', 'de')
    // For LanguageTool's rules Wörter's correct sentence is a correct example of the rule, not this one corrected.
    expect(within(items[0]).getByTestId('mistake-correct')).toHaveTextContent('Correct example Ich finde den Tisch schön. Er ist neu.')
    expect(within(items[0]).getByText('Ich finde den Tisch schön. Er ist neu.')).toHaveAttribute('lang', 'de')
    expect(within(items[0]).getByText("er, sie, es follow the noun's grammatical gender.")).toHaveAttribute('lang', 'en')
  })

  test('lists the real learner errors by level, each with the correction and how often learners at that level make it', () => {
    renderIn(<TopicTraps traps={traps} />)

    const section = screen.getByRole('region', { name: 'Real learner errors' })
    const levels = within(section).getAllByRole('heading', { level: 3 })
    expect(levels.map((heading) => heading.textContent)).toEqual(['A1', 'B2'])
    const first = within(section).getAllByRole('listitem')[0]
    expect(within(first).getByTestId('learner-sentence')).toHaveTextContent('Ich habe zwei wrong: Bruder.')
    expect(within(first).getByText('Ich habe zwei Brüder.')).toHaveAttribute('lang', 'de')
    expect(within(first).getByText('Wrong ending: 6.19 per 100 words at A1')).toBeInTheDocument()
  })

  test('a topic with neither shows nothing', () => {
    const { container } = renderIn(<TopicTraps traps={{ learnerErrors: [], mistakes: [] }} />)
    expect(container).toBeEmptyDOMElement()
  })

  test('the Bangla UI', () => {
    renderIn(<TopicTraps traps={traps} />, 'bn')
    expect(screen.getByRole('region', { name: bnMessages.Mistakes.commonMistakesTitle })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: bnMessages.Mistakes.learnerErrorsTitle })).toBeInTheDocument()
  })
})

const confusables: WordConfusablesViewModel = {
  groups: [
    {
      mistakes: [
        {
          correct: null,
          correction: 'schön',
          englishMessage: 'In the set phrase ganz schön the word is schön, with the umlaut.',
          id: 110,
          wrong: [part('Das ist ganz '), part('schon', true), part(' teuer.')],
        },
      ],
      words: [{ headword: 'schon', slug: 'schon' }],
    },
    {
      mistakes: [
        {
          correct: null,
          correction: 'schöne',
          englishMessage: null,
          id: 108,
          wrong: [part('Ich wünsche Ihnen eine '), part('schone', true), part(' Nacht.')],
        },
      ],
      words: [],
    },
  ],
  headword: 'schön',
}

describe('WordConfusables', () => {
  test('schön links to schon with the explanation, and lists its other mistakes after', () => {
    renderIn(<WordConfusables confusables={confusables} />)

    const section = screen.getByRole('region', { name: 'Easily confused' })
    const [withSchon, others] = within(section).getAllByRole('heading', { level: 3 })
    expect(withSchon).toHaveTextContent('schön or schon?')
    const link = within(withSchon).getByRole('link', { name: 'schon' })
    expect(link).toHaveAttribute('href', '/words/schon')
    expect(link).toHaveAttribute('lang', 'de')
    expect(within(section).getByText('In the set phrase ganz schön the word is schön, with the umlaut.')).toBeInTheDocument()
    expect(others).toHaveTextContent('Other mistakes with schön')
    expect(within(section).getAllByTestId('mistake-wrong').map((wrong) => wrong.textContent)).toEqual([
      'Das ist ganz wrong: schon teuer.',
      'Ich wünsche Ihnen eine wrong: schone Nacht.',
    ])
  })

  test('a word without confusable mistakes shows nothing', () => {
    const { container } = renderIn(<WordConfusables confusables={{ groups: [], headword: 'Haus' }} />)
    expect(container).toBeEmptyDOMElement()
  })

  test('the Bangla UI', () => {
    renderIn(<WordConfusables confusables={confusables} />, 'bn')
    expect(screen.getByRole('region', { name: bnMessages.Mistakes.confusablesTitle })).toBeInTheDocument()
  })
})
