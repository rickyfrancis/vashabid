// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'

import { videoTitle } from './title'

/** An invented video id of 11 characters. */
const VIDEO = 'abcDEF12_-3'
const answering = (body: BodyInit, init: ResponseInit = {}) => vi.fn<typeof fetch>(async () => new Response(body, init))
const titled = (title: unknown) => answering(JSON.stringify({ author_name: 'somebody', title }))

afterEach(() => vi.useRealTimers())

/** The name suggested for a test on YouTube (#257). YouTube is never reached: `fetch` is a stand-in. */
describe('a video’s title', () => {
  it('is asked of one fixed address with the video’s id alone, following no redirect and sending nothing else', async () => {
    const ask = titled('Hören 3 zum Üben')
    expect(await videoTitle(VIDEO, ask)).toBe('Hören 3 zum Üben')

    expect(ask).toHaveBeenCalledTimes(1)
    const [address, init] = ask.mock.calls[0]
    expect(String(address)).toBe('https://www.youtube.com/oembed?format=json&url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DabcDEF12_-3')
    expect(init).toEqual({ headers: { Accept: 'application/json' }, redirect: 'error', signal: expect.any(AbortSignal) })
  })

  it.each(['', 'short', 'abcDEF12_-34', 'abcDEF12_-/', 'https://youtu.be/abcDEF12_-3', 'abcDEF12&url', 42, null])('asks nothing for %o, which is no video id', async (id) => {
    const ask = titled('x')
    expect(await videoTitle(id, ask)).toBeNull()
    expect(ask).not.toHaveBeenCalled()
  })

  it('is one line, and no longer than a test’s name may be, without a character cut in two', async () => {
    expect(await videoTitle(VIDEO, titled('  Hören\n\t3\u0000 \u202e zum   Üben  '))).toBe('Hören 3 zum Üben')
    expect(await videoTitle(VIDEO, titled('x'.repeat(300)))).toBe('x'.repeat(120))
    expect(await videoTitle(VIDEO, titled(`${'x'.repeat(119)}🎧 und mehr`))).toBe('x'.repeat(119))
  })

  it('is not damaged by invisible characters: the joiners of Bangla stay, the others go and leave no gap', async () => {
    // Ra, a zero width joiner, virama, ya: without the joiner it is another letter.
    const rank = 'র\u200d্যাংক'
    expect(await videoTitle(VIDEO, titled(`${rank} क\u200cष`))).toBe(`${rank} क\u200cष`)
    // A soft hyphen, a mark of direction, a zero width space and a byte order mark.
    expect(await videoTitle(VIDEO, titled('\ufeffHör\u00adverstehen\u200e \u200bB1'))).toBe('Hörverstehen B1')
  })

  it.each([
    ['an answer that is not a success', answering('{"title":"x"}', { status: 404 })],
    ['what is no JSON', answering('<html>')],
    ['no title', titled(undefined)],
    ['a title that is no text', titled({ text: 'x' })],
    ['an empty title', titled('   ')],
    ['an answer of more than 16 KB', answering(JSON.stringify({ filler: 'x'.repeat(17_000), title: 'x' }))],
    ['a request that fails, as a redirect does', vi.fn<typeof fetch>(async () => Promise.reject(new TypeError('unexpected redirect')))],
  ])('is none for %s', async (_what, ask) => {
    expect(await videoTitle(VIDEO, ask)).toBeNull()
  })

  it('stops reading an answer that goes on past 16 KB', async () => {
    let sent = 0
    const cancel = vi.fn()
    const endless = new ReadableStream<Uint8Array>({ cancel, pull: (controller) => void controller.enqueue(new Uint8Array(4096).fill(32 + (sent++ % 2))) })
    expect(await videoTitle(VIDEO, answering(endless))).toBeNull()
    expect(cancel).toHaveBeenCalled()
    expect(sent).toBeLessThan(8)
  })

  it('is given up after four seconds', async () => {
    vi.useFakeTimers()
    let given: AbortSignal | null | undefined
    const never = vi.fn<typeof fetch>(
      (_address, init) =>
        new Promise((_resolve, reject) => {
          given = init?.signal
          given?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
        }),
    )
    const title = videoTitle(VIDEO, never)
    await vi.advanceTimersByTimeAsync(3999)
    expect(given!.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(await title).toBeNull()
  })
})
