import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import type { SupportMode } from '@/features/i18n/support-mode'
import { SupportModeProvider } from '@/features/i18n/support-mode-provider'
import type { VocabularyStatus } from '@/features/learning/vocabulary-service'
import { fireEvent, render, screen, waitFor, within } from '@/test/render'
import type { WordHooks } from './types'

const { removeMemoryHook, saveMemoryHook } = vi.hoisted(() => ({ removeMemoryHook: vi.fn(), saveMemoryHook: vi.fn() }))
vi.mock('./actions', () => ({ removeMemoryHook, saveMemoryHook }))

import { WordMemoryHook } from './word-memory-hook'

const image = {
  alt: 'A long beach',
  credit: {
    attribution: 'Maria Beispiel',
    licenseName: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Beach.png',
  },
  height: 400,
  src: '/api/media/file/beach.png',
  width: 600,
}
const english = { keyword: 'strand', scene: 'A strand of seaweed lies on the beach.' }
const bangla = { keyword: 'স্ট্র্যান্ড', scene: null }
const none: WordHooks = { editorsImage: null, genderImage: null, own: null, shown: null }
const editors: WordHooks = { ...none, editorsImage: image, shown: { bangla, english, image, kind: 'editors' } }
const own: WordHooks = {
  ...none,
  editorsImage: image,
  own: { keepEditorsImage: false, keyword: 'stranded', scene: 'Stranded on the beach.' },
  shown: { image: null, keyword: 'stranded', kind: 'own', scene: 'Stranded on the beach.' },
}
const masculine: WordHooks = {
  ...none,
  genderImage: {
    bangla: 'ফেটে যায়',
    english: 'It explodes.',
    gender: 'masculine',
    image: { alt: '', credit: null, height: 240, src: '/gender-images/masculine.svg', width: 320 },
  },
}

function show(
  hooks: WordHooks,
  { locale = 'en', mode = 'en', status = 'learning' }: { locale?: 'bn' | 'en'; mode?: SupportMode; status?: null | VocabularyStatus } = {},
) {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'bn' ? bnMessages : enMessages}>
      <SupportModeProvider initialMode={mode}>
        <WordMemoryHook hooks={hooks} slug="der-strand" status={status} />
      </SupportModeProvider>
    </NextIntlClientProvider>,
  )
}

const posted = (action: typeof saveMemoryHook) => Object.fromEntries((action.mock.calls.at(-1)!.at(-1) as FormData).entries())

beforeEach(() => {
  removeMemoryHook.mockReset().mockResolvedValue({ status: 'removed' })
  saveMemoryHook.mockReset().mockResolvedValue({ status: 'saved' })
})

describe("a word's memory hook on its page", () => {
  test.each([
    ['en', true, false],
    ['bn', false, true],
    ['both', true, true],
  ] as const)("the editors' hook with support in %s", (mode, showsEnglish, showsBangla) => {
    show(editors, { mode, status: 'visitor' })

    expect(screen.queryByText('strand') !== null).toBe(showsEnglish)
    expect(screen.queryByText('স্ট্র্যান্ড') !== null).toBe(showsBangla)
    expect(screen.getByRole('img', { name: 'A long beach' })).toBeInTheDocument()
  })

  test('an English hook, its image too, is not shown to a learner with support in Bangla only', () => {
    show({ ...editors, shown: { bangla: null, english, image, kind: 'editors' } }, { mode: 'bn', status: 'visitor' })

    expect(screen.queryByTestId('word-memory-hook')).toBeNull()
  })

  test("an image shows its author and license, with their links", () => {
    show(editors)

    expect(screen.getByRole('link', { name: /Maria Beispiel/ })).toHaveAttribute('href', image.credit.sourceUrl)
    expect(screen.getByRole('link', { name: /CC BY-SA 4.0/ })).toHaveAttribute('href', image.credit.licenseUrl)
  })

  test('the gender image says what happens to the thing, in the support language', () => {
    show(masculine, { mode: 'bn', status: 'visitor' })

    expect(screen.getByText('ফেটে যায়')).toBeInTheDocument()
    expect(screen.queryByText('It explodes.')).toBeNull()
  })

  test('a visitor with nothing to see gets no section; nobody without a vocabulary word gets a form', () => {
    show(none, { status: 'visitor' })
    expect(screen.queryByTestId('word-memory-hook')).toBeNull()

    show(none, { status: 'not-in-vocabulary' })
    expect(screen.getByText(enMessages.MemoryHooks.needsVocabulary)).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe("the learner's own hook", () => {
  test('is written in a form, which closes once saved', async () => {
    show(editors)
    fireEvent.click(screen.getByRole('button', { name: 'Write your own instead' }))

    const keyword = screen.getByRole('textbox', { name: 'Keyword' })
    expect(keyword).toHaveAttribute('maxlength', '80')
    expect(screen.getByRole('textbox', { name: 'Scene' })).toHaveAttribute('maxlength', '500')
    fireEvent.change(keyword, { target: { value: 'stranded' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Scene' }), { target: { value: 'On the beach.' } })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Keep the editors’ image with my hook' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Your hook is saved.')).toBeInTheDocument()
    expect(posted(saveMemoryHook)).toEqual({ keepEditorsImage: 'on', keyword: 'stranded', scene: 'On the beach.', slug: 'der-strand' })
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  test('offers to keep the image only where editors have one', () => {
    show(none)
    fireEvent.click(screen.getByRole('button', { name: 'Write your own hook' }))

    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  test('is edited from what it is, and a refused save keeps what was typed and names the field', async () => {
    saveMemoryHook.mockResolvedValue({ problem: 'keyword-missing', status: 'invalid' })
    show(own)
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(screen.getByRole('textbox', { name: 'Keyword' })).toHaveValue('stranded')

    fireEvent.change(screen.getByRole('textbox', { name: 'Scene' }), { target: { value: 'Another scene.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Keyword' })).toHaveAccessibleDescription(/Enter a keyword/))
    expect(screen.getByRole('textbox', { name: 'Keyword' })).toBeInvalid()
    expect(screen.getByRole('textbox', { name: 'Scene' })).toHaveValue('Another scene.')
    expect(screen.getByRole('textbox', { name: 'Scene' })).toBeValid()
  })

  test('is removed, even when the word is no longer in the vocabulary', async () => {
    show(own, { status: 'not-in-vocabulary' })
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))

    expect(await screen.findByText('Your hook is removed.')).toBeInTheDocument()
    expect(posted(removeMemoryHook)).toEqual({ slug: 'der-strand' })
  })

  test.each(['error', 'not-in-vocabulary', 'visitor'])('a save that ends in "%s" says so and keeps the form', async (status) => {
    saveMemoryHook.mockResolvedValue({ status })
    show(own)
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Keyword' })).toHaveValue('stranded')
  })

  test('a save refused because the session has ended offers signing in in a new tab and keeps what was typed', async () => {
    saveMemoryHook.mockRejectedValue(new Error('session-ended'))
    show(own)
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Scene' }), { target: { value: 'Another scene.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Your session has ended.')
    expect(screen.getByRole('link', { name: /^Sign in/ })).toHaveAttribute('target', '_blank')
    expect(screen.getByRole('textbox', { name: 'Scene' })).toHaveValue('Another scene.')
  })

  test('a removal refused because the session has ended offers signing in in a new tab', async () => {
    removeMemoryHook.mockRejectedValue(new Error('session-ended'))
    show(own)
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Your session has ended.')
    expect(screen.getByRole('link', { name: /^Sign in/ })).toHaveAttribute('target', '_blank')
  })

  test.each([['save', saveMemoryHook], ['remove', removeMemoryHook]] as const)('a %s that failed for another reason offers no signing in', async (kind, action) => {
    action.mockRejectedValue(new Error('offline'))
    show(own)
    if (kind === 'save') fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: kind === 'save' ? 'Save' : 'Remove' }))

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Sign in/ })).toBeNull()
  })

  test('in Bangla', () => {
    show(own, { locale: 'bn', mode: 'bn' })
    const section = within(screen.getByTestId('word-memory-hook'))

    expect(section.getByRole('heading', { name: bnMessages.MemoryHooks.title })).toBeInTheDocument()
    expect(section.getByRole('button', { name: bnMessages.MemoryHooks.edit })).toBeInTheDocument()
  })
})
