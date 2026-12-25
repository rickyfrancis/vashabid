import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { asksBeforeLeaving, describeBothDesigns, inDesign, isPlayer } from '@/test/designs'
import { act, fireEvent, render, screen } from '@/test/render'
import bnMessages from '../../../../../messages/bn.json'
import enMessages from '../../../../../messages/en.json'
import type { GradingOffer, HandwritingView, LetterView, WritingView } from '../types'
import { WritingScreen } from '../writing-screen'

const { actions } = vi.hoisted(() => ({
  actions: {
    agreeToAi: vi.fn(), readPhotos: vi.fn(), readWriting: vi.fn(), removePhoto: vi.fn(), saveLetter: vi.fn(), typeItself: vi.fn(), writeByHand: vi.fn(),
  },
}))
vi.mock('../requests', async (load) => ({ ...(await load<typeof import('../requests')>()), ...actions }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
}))

const handwriting = (changes: Partial<HandwritingView> = {}): HandwritingView => ({
  failure: null, filledIn: false, photos: [], photosGone: false, photosUntil: null, read: null, state: 'draft', typesItself: false, ...changes,
})
const letter = (changes: Partial<LetterView> = {}): LetterView => ({
  failure: null, grade: null, handwriting: null, id: 3, personPoints: null, plan: { closing: '', greeting: '', points: ['', '', '', ''] }, practice: [], revision: 'r0',
  savedAt: Date.UTC(2027, 0, 10, 9), state: 'draft', text: '', version: 1, ...changes,
})
const viewWith = (first: LetterView): WritingView => ({
  comparison: null, earlier: [], first, isRetired: false, mode: 'practice', model: null, second: null, secondsLeft: null,
  task: { id: 9, points: ['Grund', 'Dauer', 'Übung', 'Material'], situation: 'Schreiben Sie an Frau Lorenz.', topic: 'unterricht' },
  topics: [],
})
const photos = [{ id: 11 }, { id: 12 }]
const read = 'Liebe Frau Lorenz,\n\nich kan nächste Woche nicht kommen, weil ich [?] bin.'

async function show(first: LetterView, offer: GradingOffer = { kind: 'agreed', provider: 'anthropic' }, locale: 'bn' | 'en' = 'en') {
  if (!actions.readWriting.getMockImplementation()) actions.readWriting.mockImplementation(async () => viewWith(first))
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      {inDesign(<WritingScreen account={5} offer={offer} view={viewWith(first)} />)}
    </NextIntlClientProvider>,
  )
  await pass()
}
const pass = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))
const press = async (name: RegExp | string) => {
  fireEvent.click(screen.getByRole('button', { name }))
  await pass()
}

HTMLElement.prototype.scrollIntoView = () => {}
const sent = vi.fn()
beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2027, 0, 10, 10) })
  localStorage.clear()
  for (const action of Object.values(actions)) action.mockReset()
  actions.saveLetter.mockResolvedValue({ kind: 'saved' })
  actions.agreeToAi.mockResolvedValue({ kind: 'agreed' })
  sent.mockReset()
  vi.stubGlobal('fetch', sent)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describeBothDesigns('a letter written by hand (#157)', () => {
  test('is offered on a letter being written, and then takes photos from the camera or a file', async () => {
    const byHand = viewWith(letter({ handwriting: handwriting() }))
    actions.writeByHand.mockResolvedValue(byHand)
    await show(letter())
    await press('Write by hand')
    expect(actions.writeByHand).toHaveBeenCalledWith(5, 9, 3)
    expect(screen.getByRole('heading', { name: 'Your letter on paper' })).toHaveFocus()

    const camera = screen.getByLabelText('Take a photo')
    expect(camera).toHaveAttribute('capture', 'environment')
    expect(camera).toHaveAttribute('accept', 'image/jpeg,image/png')
    expect(screen.getByLabelText('Choose a photo')).not.toHaveAttribute('capture')
    // Until a photo is sent, the letter can still be typed (review 1).
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toBeVisible()

    sent.mockResolvedValue(Response.json({ id: 11, kind: 'added' }, { status: 201 }))
    actions.readWriting.mockResolvedValue(viewWith(letter({ handwriting: handwriting({ photos: [{ id: 11 }] }) })))
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff, 1])], 'page.jpg', { type: 'image/jpeg' })
    fireEvent.change(camera, { target: { files: [file] } })
    await pass()
    const [address, request] = sent.mock.calls[0]
    expect(address).toMatch(/^\/en\/exams\/dtz-b1\/practise\/writing\/photos\?letter=3&size=4&take=[\w-]+$/)
    expect(request).toMatchObject({ body: file, headers: { 'Content-Type': 'application/octet-stream' }, method: 'POST' })
    expect(screen.getByRole('img', { name: 'Page 1 of your letter' })).toHaveAttribute('src', '/en/exams/dtz-b1/practise/writing/photos/11')
    expect(screen.getByText(/They are deleted when you hand in your letter, after 7 days at the latest/)).toBeVisible()
  })

  test('says plainly why a photo was refused, such as one in HEIC', async () => {
    await show(letter({ handwriting: handwriting() }))
    sent.mockResolvedValue(Response.json({ kind: 'refused', reason: 'heic' }, { status: 415 }))
    fireEvent.change(screen.getByLabelText('Choose a photo'), { target: { files: [new File(['x'], 'IMG.HEIC')] } })
    await pass()
    expect(screen.getByRole('alert')).toHaveTextContent(/iPhone format HEIC, which can't be read here/)
  })

  test('removes a photo while the letter is written, and takes no more than 3', async () => {
    await show(letter({ handwriting: handwriting({ photos: [...photos, { id: 13 }] }) }))
    expect(screen.queryByLabelText('Take a photo')).toBeNull()
    expect(screen.getByText('You have 3 photos. Remove one to add another.')).toBeVisible()
    actions.removePhoto.mockResolvedValue(viewWith(letter({ handwriting: handwriting({ photos }) })))
    await press('Remove page 3')
    expect(actions.removePhoto).toHaveBeenCalledWith(5, 9, 13)
    expect(screen.getAllByRole('img')).toHaveLength(2)
  })

  test('with AI: read in the background, then corrected beside the photos, and the reading may be wrong', async () => {
    await show(letter({ handwriting: handwriting({ photos }) }))
    actions.readPhotos.mockResolvedValue(viewWith(letter({ handwriting: handwriting({ photos, state: 'waiting' }) })))
    actions.readWriting.mockResolvedValue(viewWith(letter({ handwriting: handwriting({ photos, state: 'running' }) })))
    await press('Read my letter')
    expect(actions.readPhotos).toHaveBeenCalledWith(5, 9, 3)
    expect(screen.getByRole('heading', { name: 'Your letter is being read' })).toBeVisible()
    await pass(4_000)
    expect(screen.getByRole('heading', { name: 'Your letter is being read' })).toBeVisible()

    const done = viewWith(letter({ handwriting: handwriting({ filledIn: true, photos, read: { readable: true, text: read }, state: 'done' }), revision: 'read-1', text: read }))
    actions.readWriting.mockResolvedValue(done)
    await pass(4_000)
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveValue(read)
    expect(screen.getByRole('region', { name: 'Check the text that was read' })).toHaveTextContent(/The reading may be wrong.*Your correction counts/)
    expect(screen.getByRole('img', { name: 'Page 2 of your letter' })).toBeVisible()
    // The plan was made on paper.
    expect(screen.queryByRole('region', { name: '1. Plan' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Hand in' })).toBeEnabled()
  })

  test('shows what was read beside a letter that had a text already', async () => {
    await show(letter({ handwriting: handwriting({ photos, read: { readable: true, text: read }, state: 'done' }), text: 'Liebe Frau' }))
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveValue('Liebe Frau')
    expect(screen.getByText(/Your letter already had a text/)).toBeVisible()
    expect(screen.getByText(/ich kan nächste Woche/)).toHaveAttribute('lang', 'de')
  })

  test('asks for consent before the photos are read for the first time', async () => {
    await show(letter({ handwriting: handwriting({ photos }) }), { kind: 'ask', provider: 'anthropic' })
    await press('Read my letter')
    expect(screen.getByText(/or the photos of a letter you wrote by hand/)).toBeVisible()
    actions.readPhotos.mockResolvedValue(viewWith(letter({ handwriting: handwriting({ photos, state: 'waiting' }) })))
    await press('Yes, have it read and graded by AI')
    expect(actions.agreeToAi).toHaveBeenCalledWith(5, 'anthropic')
    expect(actions.readPhotos).toHaveBeenCalledWith(5, 9, 3)
  })

  test('without AI: the learner types the letter from their pages, with the photos beside the editor', async () => {
    await show(letter({ handwriting: handwriting({ photos }) }), { kind: 'unavailable' })
    expect(screen.queryByRole('button', { name: 'Read my letter' })).toBeNull()
    expect(screen.getByText('Type your letter from your pages. Your photos are beside the text.')).toBeVisible()
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toBeVisible()
    expect(screen.getByRole('img', { name: 'Page 1 of your letter' })).toBeVisible()
  })

  test('says why the photos were not read, and they can be read again or typed', async () => {
    await show(letter({ handwriting: handwriting({ failure: 'account-limit', photos, state: 'failed' }) }))
    expect(screen.getByRole('region', { name: 'Your photos were not read' })).toHaveTextContent(/used all of today's AI requests/)
    expect(screen.getByRole('button', { name: 'Read the photos again' })).toBeVisible()
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toBeVisible()
  })

  test('in Bangla', async () => {
    await show(letter({ handwriting: handwriting({ photos }) }), { kind: 'agreed', provider: 'anthropic' }, 'bn')
    expect(screen.getByRole('heading', { name: 'কাগজে লেখা আপনার চিঠি' })).toBeVisible()
    expect(screen.getByRole('img', { name: 'আপনার চিঠির পাতা 1' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'আমার চিঠি পড়ুন' })).toBeVisible()
  })

  test('after a reading that found no letter, takes other photos, and reads again (review 1)', async () => {
    await show(letter({ handwriting: handwriting({ photos, read: { readable: false, text: '' }, state: 'done' }) }))
    expect(screen.getByText(/Take clearer photos/)).toBeVisible()
    expect(screen.getByLabelText('Take a photo')).toBeInTheDocument()
    actions.removePhoto.mockResolvedValue(viewWith(letter({ handwriting: handwriting({ photos: [photos[0]] }) })))
    await press('Remove page 2')
    expect(actions.removePhoto).toHaveBeenCalledWith(5, 9, 12)
    expect(screen.getByRole('button', { name: 'Read my letter' })).toBeVisible()
  })

  test('"Type it myself" is kept by the server, so the editor stays after a reload (review 1)', async () => {
    await show(letter({ handwriting: handwriting({ photos }) }))
    expect(screen.queryByRole('textbox', { name: 'Your letter' })).toBeNull()
    actions.typeItself.mockResolvedValue(viewWith(letter({ handwriting: handwriting({ photos, typesItself: true }) })))
    await press('Type it myself')
    expect(actions.typeItself).toHaveBeenCalledWith(5, 9, 3)
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toBeVisible()
  })

  test('"Type it myself" can be undone: the photos can still be read (fix 2)', async () => {
    await show(letter({ handwriting: handwriting({ photos, typesItself: true }), text: 'Liebe' }))
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveValue('Liebe')
    actions.readPhotos.mockResolvedValue(viewWith(letter({ handwriting: handwriting({ photos, state: 'waiting' }), text: 'Liebe' })))
    await press('Read my letter instead')
    expect(actions.readPhotos).toHaveBeenCalledWith(5, 9, 3)
  })

  test('shows the editor of a letter that has a text, also with photos to read (review 1)', async () => {
    await show(letter({ handwriting: handwriting({ photos }), text: 'Liebe Frau' }))
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveValue('Liebe Frau')
  })

  test('asks for consent to have the photos read, not only graded (review 1)', async () => {
    await show(letter({ handwriting: handwriting({ photos }) }), { kind: 'ask', provider: 'anthropic' })
    await press('Read my letter')
    expect(screen.getByText(/to read the photos of a letter you wrote by hand into text/)).toBeVisible()
    // Its title and its button name the reading too (fix 2).
    expect(screen.getByRole('region', { name: 'May an AI read and grade your letter?' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Yes, have it read and graded by AI' })).toBeVisible()
  })
})

describeBothDesigns('a photo on its way (#178)', () => {
  test('is asked about before leaving, in the player only', async () => {
    await show(letter({ handwriting: handwriting() }))
    expect(asksBeforeLeaving()).toBe(false)
    sent.mockReturnValue(new Promise(() => {}))
    fireEvent.change(screen.getByLabelText('Choose a photo'), { target: { files: [new File(['x'], 'page.jpg', { type: 'image/jpeg' })] } })
    await pass()
    expect(asksBeforeLeaving()).toBe(isPlayer())
  })
})
