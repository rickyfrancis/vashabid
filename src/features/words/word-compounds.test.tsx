import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { render, screen, within } from '@/test/render'
import type { WordDetailCompoundViewModel } from './relations-view-model'
import { WordCompounds } from './word-compounds'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

function compound(
  lemma: string,
  position: WordDetailCompoundViewModel['position'],
  linking: null | string = null,
  slug: null | string = null,
): WordDetailCompoundViewModel {
  return { lemma, linking, position, slug, wordType: 'noun' }
}

function show(
  compounds: WordDetailCompoundViewModel[],
  {
    headword = 'Arzt',
    locale = 'en',
    wordType = 'noun',
  }: { headword?: string; locale?: 'bn' | 'en'; wordType?: 'noun' | 'verb' } = {},
) {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'bn' ? bnMessages : enMessages}>
      <WordCompounds compounds={compounds} headword={headword} wordType={wordType} />
    </NextIntlClientProvider>,
  )
}

const lemmas = (list: HTMLElement) => within(list).getAllByRole('listitem').map((item) => item.textContent)
const groupTitles = () => screen.queryAllByRole('heading', { level: 3 }).map((title) => title.textContent)
const genderNote = /take its gender and plural/

describe('the word page compounds (#231)', () => {
  test('der Arzt: Zahnarzt and Arzttermin stand in different groups, the end group first', () => {
    show([
      compound('Arzttermin', 'first'),
      compound('Zahnarzt', 'last', null, 'der-zahnarzt'),
      compound('Arztpraxis', 'first'),
      compound('Notarztwagen', 'middle'),
      compound('Arztroman', null),
    ])

    expect(screen.getByRole('region', { name: 'Compounds' })).toBeVisible()
    expect(groupTitles()).toEqual(['Ending in Arzt', 'Starting with Arzt', 'Other compounds with Arzt'])
    expect(lemmas(screen.getByRole('list', { name: 'Ending in Arzt' }))).toEqual(['Zahnarzt'])
    expect(lemmas(screen.getByRole('list', { name: 'Starting with Arzt' }))).toEqual(['Arzttermin', 'Arztpraxis'])
    expect(lemmas(screen.getByRole('list', { name: 'Other compounds with Arzt' }))).toEqual([
      'Notarztwagen',
      'Arztroman',
    ])
    expect(screen.getByRole('link', { name: 'Zahnarzt' })).toHaveAttribute('href', '/words/der-zahnarzt')
    expect(screen.getByText('Arztpraxis')).toHaveAttribute('lang', 'de')
    for (const title of screen.getAllByRole('heading', { level: 3 })) {
      expect(within(title).getByText('Arzt')).toHaveAttribute('lang', 'de')
    }
  })

  test('empty groups are left out', () => {
    show([compound('Arzttermin', 'first')])

    expect(groupTitles()).toEqual(['Starting with Arzt'])
    expect(screen.queryByText(genderNote)).not.toBeInTheDocument()
  })

  test('compounds without a position are all shown, not called "other"', () => {
    show([compound('Arztroman', null)])

    expect(groupTitles()).toEqual(['Compounds with Arzt'])
    expect(screen.getByText('Arztroman')).toBeVisible()
  })

  test('nothing is rendered without compounds', () => {
    const { container } = show([])

    expect(container).toBeEmptyDOMElement()
  })

  test('the end group of a noun says that the compound takes its gender and plural', () => {
    show([compound('Zahnarzt', 'last')])

    expect(screen.getByText('Compound nouns that end in it usually take its gender and plural.')).toBeVisible()
  })

  test('the end group of a word that is not a noun says nothing about gender', () => {
    show([compound('teilhaben', 'last')], { headword: 'haben', wordType: 'verb' })

    expect(screen.getByRole('list', { name: 'Ending in haben' })).toBeVisible()
    expect(screen.queryByText(genderNote)).not.toBeInTheDocument()
  })

  test('a compound with linking letters shows them; one without shows nothing extra', () => {
    show([compound('Todesangst', 'first', 'es', 'die-todesangst'), compound('Angsthase', 'first')], {
      headword: 'Tod',
    })

    const [linked, plain] = within(screen.getByRole('list', { name: 'Starting with Tod' })).getAllByRole('listitem')
    expect(linked).toHaveTextContent('Todesangst · linking letters -es-')
    expect(within(linked).getByText('-es-')).toHaveAttribute('lang', 'de')
    expect(within(linked).getByRole('link', { name: 'Todesangst' })).toBeVisible()
    expect(plain.textContent).toBe('Angsthase')
  })

  test('the group titles and linking letters have Bangla UI strings', () => {
    show([compound('Zahnarzt', 'last'), compound('Arzttermin', 'first', 'es'), compound('Arztroman', null)], {
      locale: 'bn',
    })

    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(3)
    expect(screen.getByRole('list', { name: /Arzt দিয়ে শেষ/ })).toBeVisible()
    expect(screen.getByText('-es-').closest('li')).toHaveTextContent('সংযোগ অক্ষর -es-')
    expect(Object.keys(bnMessages.WordCompounds).sort()).toEqual(Object.keys(enMessages.WordCompounds).sort())
  })
})
